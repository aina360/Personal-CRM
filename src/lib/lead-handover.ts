import { db } from "@/lib/db";
import { notifyAndPush } from "@/lib/notify";
import { broadcastLeadChange } from "@/lib/leads";
import { broadcastProjectChange, logProjectActivity } from "@/lib/projects";
import { broadcastTaskChange } from "@/lib/tasks";
import { broadcastSocialChange, logSocialClientActivity } from "@/lib/social-media";
import {
  HANDOVER_TASK_DAYS,
  daysFrom,
  handoverClientName,
  handoverPlan,
  handoverProjectName,
  handoverTaskDescription,
  handoverTaskTitle,
} from "@/lib/lead-handover-core";

export interface HandoverInput {
  departmentId: string;
  deliveryLeadId: string | null;
  createClient: boolean;
  createProject: boolean;
  createTask: boolean;
}

export class HandoverError extends Error {
  constructor(
    message: string,
    readonly status = 400
  ) {
    super(message);
  }
}

function isUniqueViolation(err: unknown) {
  return !!err && typeof err === "object" && "code" in err && err.code === "P2002";
}

/**
 * Hands a Won lead over to delivery (blueprint step 3): the client record,
 * a project in the delivery department with the product's 30-day milestones,
 * and a handover task for the delivery lead, due within a day. A Social Media
 * Marketing lead also gets the Social Media team's client folder, unless it
 * already has one. All of it is created together or not at all, and a lead
 * can only be handed over once.
 */
export async function handOverLead(actor: { id: string; name: string }, leadId: string, input: HandoverInput) {
  const lead = await db.lead.findUnique({
    where: { id: leadId },
    include: { assignedTo: { select: { id: true, name: true, surname: true } }, handover: true },
  });
  if (!lead || lead.deletedAt) throw new HandoverError("Not found", 404);
  if (lead.status !== "WON") throw new HandoverError("Only a Won lead can be handed over.");
  if (lead.handover) throw new HandoverError("This lead has already been handed over.", 409);
  const plan = handoverPlan(lead.product);
  if (!plan || !lead.product) throw new HandoverError("Set the lead's product first: it decides the client type and the milestones.");
  if (!input.createClient && !input.createProject) throw new HandoverError("Choose at least the client or the project.");

  const [department, deliveryLead] = await Promise.all([
    db.department.findUnique({ where: { id: input.departmentId }, select: { id: true } }),
    input.deliveryLeadId ? db.user.findUnique({ where: { id: input.deliveryLeadId }, select: { id: true, name: true } }) : null,
  ]);
  if (!department) throw new HandoverError("Choose the department that will deliver it.");
  if (input.deliveryLeadId && !deliveryLead) throw new HandoverError("That delivery lead no longer exists.");

  const product = lead.product;
  const now = new Date();
  const salespersonName = lead.assignedTo ? [lead.assignedTo.name, lead.assignedTo.surname].filter(Boolean).join(" ") : null;
  const ownerId = deliveryLead?.id ?? lead.assignedToId ?? null;
  const wantsSocialFolder = plan.category === "SMM" && !lead.convertedToClientId;

  let result;
  try {
    result = await db.$transaction(async (tx) => {
      // Claimed first, so two people clicking at once can't both hand it over.
      await tx.leadHandover.create({ data: { leadId, createdById: actor.id, deliveryLeadId: ownerId } });

      let clientId: string | null = null;
      if (input.createClient) {
        const team = [
          ...(ownerId ? [{ userId: ownerId, role: "Delivery lead" }] : []),
          ...(lead.assignedToId && lead.assignedToId !== ownerId ? [{ userId: lead.assignedToId, role: "Salesperson" }] : []),
        ];
        const client = await tx.client.create({
          data: {
            name: handoverClientName(lead),
            category: plan.category,
            reason: `${product}. Won from the lead "${lead.name}"${salespersonName ? ` by ${salespersonName}` : ""}.`,
            ownerName: lead.name,
            mobile: lead.phone,
            email: lead.email,
            productStart: now,
            createdById: actor.id,
            team: { create: team },
          },
        });
        clientId = client.id;
      }

      let socialClientId: string | null = null;
      if (wantsSocialFolder) {
        const social = await tx.socialClient.create({
          data: {
            name: lead.name,
            companyName: lead.company,
            contactPerson: lead.name,
            phone: lead.phone,
            email: lead.email,
            stage: "APPROVAL",
            approvedAt: now,
            assignedToId: ownerId,
            createdById: actor.id,
            departmentId: department.id,
            planNotes: `Handed over from the lead "${lead.name}".`,
          },
        });
        socialClientId = social.id;
        await tx.lead.update({ where: { id: leadId }, data: { convertedToClientId: social.id } });
      }

      let projectId: string | null = null;
      let projectTask: { id: string; mirrorId: string } | null = null;
      let memberIds: string[] = [];
      if (input.createProject) {
        memberIds = [...new Set([actor.id, ownerId, lead.assignedToId].filter((id): id is string => !!id))];
        const project = await tx.project.create({
          data: {
            name: handoverProjectName(lead, product),
            description: `${product} for ${handoverClientName(lead)}. Handed over from the lead "${lead.name}".`,
            departmentId: department.id,
            status: "ACTIVE",
            startDate: now,
            endDate: daysFrom(now, Math.max(...plan.milestones.map((m) => m.days))),
            assignedToId: ownerId,
            assignees: { connect: ownerId ? [{ id: ownerId }] : [] },
            createdById: actor.id,
            members: { create: memberIds.map((userId) => ({ userId, role: userId === actor.id ? "owner" : "member" })) },
            milestones: { create: plan.milestones.map((m) => ({ title: m.title, dueDate: daysFrom(now, m.days) })) },
          },
          include: { milestones: { orderBy: { dueDate: "asc" }, select: { id: true } } },
        });
        projectId = project.id;

        if (input.createTask) {
          const task = await tx.projectTask.create({
            data: {
              projectId: project.id,
              milestoneId: project.milestones[0]?.id ?? null,
              title: handoverTaskTitle(lead),
              description: handoverTaskDescription(lead, product, salespersonName),
              dueDate: daysFrom(now, HANDOVER_TASK_DAYS),
              assignedToId: ownerId,
              assignedById: actor.id,
              createdById: actor.id,
            },
          });
          // Its copy in the Tasks module, linked the same way as any project task's.
          const mirror = await tx.task.create({
            data: {
              title: task.title,
              description: task.description,
              status: task.status,
              priority: "HIGH",
              dueDate: task.dueDate,
              assignedToId: ownerId,
              assignees: { connect: ownerId ? [{ id: ownerId }] : [] },
              createdById: actor.id,
              projectTaskParentId: task.id,
            },
          });
          projectTask = { id: task.id, mirrorId: mirror.id };
        }
      }

      const handover = await tx.leadHandover.update({
        where: { leadId },
        data: { clientId, projectId, projectTaskId: projectTask?.id ?? null, socialClientId },
      });
      await tx.leadActivity.create({
        data: { leadId, actorId: actor.id, action: "handed_over", meta: { clientId, projectId, socialClientId, product } },
      });
      return { handover, project: projectId ? { id: projectId, departmentId: department.id } : null, projectTask, memberIds };
    });
  } catch (err) {
    if (isUniqueViolation(err)) throw new HandoverError("This lead has already been handed over.", 409);
    throw err;
  }

  // After the commit: activity logs, live updates and the delivery lead's alert.
  if (result.project) {
    await logProjectActivity(result.project.id, actor.id, "created", { fromLeadId: leadId });
    if (result.projectTask) await logProjectActivity(result.project.id, actor.id, "task_added", { title: handoverTaskTitle(lead) });
    broadcastProjectChange("project_created", result.project, result.memberIds);
  }
  if (result.projectTask) {
    broadcastTaskChange("task_created", { id: result.projectTask.mirrorId, createdById: actor.id, assignedToId: ownerId });
  }
  if (result.handover.socialClientId) {
    await logSocialClientActivity(result.handover.socialClientId, actor.id, "created_from_lead", { leadId });
    await broadcastSocialChange("social_client_created", { clientId: result.handover.socialClientId });
  }
  broadcastLeadChange("lead_updated", lead);
  if (ownerId && ownerId !== actor.id) {
    await notifyAndPush(
      ownerId,
      "lead_handed_over",
      { leadId, leadName: lead.name, actorName: actor.name, projectId: result.project?.id ?? null },
      {
        title: "New client handed over to you",
        body: `${actor.name} handed over ${handoverClientName(lead)} (${product}). Hold the kickoff within 3 working days.`,
        url: result.project ? `/projects/${result.project.id}` : "/admin/clients",
        tag: `handover-${leadId}`,
      }
    );
  }
  return result.handover;
}
