import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { db } from "@/lib/db";
import { getCurrentUser } from "@/lib/auth";
import { isAdmin } from "@/lib/permissions";
import { encryptSecret } from "@/lib/crypto";
import { getAppUrl } from "@/lib/app-settings";
import { fetchVartifyAccount, getVartifyConfig, listVartifyTemplates, VartifyError, type VartifyTemplate } from "@/lib/vartify";
import {
  VARTIFY_ALLOWED_DOMAIN,
  WELCOME_VAR_FIELDS,
  isAllowedVartifyAccount,
  isWelcomeVarField,
  parseWelcomeByProduct,
  type WelcomeChoice,
} from "@/lib/vartify-core";
import { LEAD_PRODUCTS } from "@/lib/lead-products";

const SETTINGS_ID = "default";

function requiredAccountLabel() {
  return process.env.VARTIFY_ACCOUNT_EMAIL?.trim() || `an @${VARTIFY_ALLOWED_DOMAIN} account`;
}

/** Everything the WhatsApp Settings page shows. Never the token or the secret themselves. */
async function snapshot() {
  const [row, cfg, appUrl] = await Promise.all([
    db.whatsAppSettings.findUnique({ where: { id: SETTINGS_ID } }),
    getVartifyConfig(),
    getAppUrl(),
  ]);

  let templates: VartifyTemplate[] = [];
  let templatesError: string | null = null;
  if (cfg) {
    try {
      templates = await listVartifyTemplates();
    } catch (err) {
      templatesError = err instanceof VartifyError ? err.message : "Couldn't load templates";
    }
  }

  return {
    connected: !!cfg,
    hasWebhookSecret: !!cfg?.webhookSecret,
    accountEmail: row?.accountEmail ?? null,
    accountName: row?.accountName ?? null,
    requiredAccount: requiredAccountLabel(),
    webhookUrl: appUrl ? `${appUrl}/api/webhooks/vartify` : null,
    welcomeTemplate: row?.welcomeTemplate ?? null,
    welcomeTemplateVars: Array.isArray(row?.welcomeTemplateVars) ? row.welcomeTemplateVars.filter(isWelcomeVarField) : [],
    welcomeByProduct: parseWelcomeByProduct(row?.welcomeByProduct),
    products: LEAD_PRODUCTS,
    varFields: WELCOME_VAR_FIELDS,
    templates,
    templatesError,
  };
}

export async function GET() {
  const user = await getCurrentUser();
  if (!user || !isAdmin(user)) return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  return NextResponse.json(await snapshot());
}

const putSchema = z.object({
  // Empty or absent leaves the saved value as it is.
  apiToken: z.string().trim().max(500).optional(),
  webhookSecret: z.string().trim().max(500).optional(),
  // null turns the welcome automation off (for welcomeProduct: that product
  // falls back to the default template again).
  welcomeTemplate: z.string().trim().min(1).max(512).nullable().optional(),
  welcomeTemplateVars: z.array(z.string()).max(20).optional(),
  // Which product the welcome template is for; absent means the default.
  welcomeProduct: z.enum(LEAD_PRODUCTS).optional(),
  disconnect: z.boolean().optional(),
});

export async function PUT(req: NextRequest) {
  const user = await getCurrentUser();
  if (!user || !isAdmin(user)) return NextResponse.json({ error: "Forbidden" }, { status: 403 });

  const parsed = putSchema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: "Invalid input" }, { status: 400 });
  const d = parsed.data;

  if (d.disconnect) {
    await db.whatsAppSettings.upsert({
      where: { id: SETTINGS_ID },
      create: { id: SETTINGS_ID, updatedById: user.id },
      update: {
        apiToken: null,
        webhookSecret: null,
        accountEmail: null,
        accountName: null,
        welcomeTemplate: null,
        welcomeByProduct: {},
        updatedById: user.id,
      },
    });
    return NextResponse.json(await snapshot());
  }

  const data: Record<string, unknown> = { updatedById: user.id };

  if (d.apiToken) {
    // Only Aina Tech's own Vartify account may be connected — check who the
    // token belongs to before it is saved.
    let account;
    try {
      account = await fetchVartifyAccount(d.apiToken);
    } catch (err) {
      const message = err instanceof VartifyError ? err.message : "Couldn't check the token with Vartify";
      return NextResponse.json({ error: message }, { status: 400 });
    }
    if (!isAllowedVartifyAccount(account.email, process.env.VARTIFY_ACCOUNT_EMAIL)) {
      return NextResponse.json(
        {
          error: `This token belongs to the Vartify account ${account.email ?? "(no email)"}. Only ${requiredAccountLabel()} can be connected — create the token while signed in to Aina Tech's Vartify account.`,
        },
        { status: 400 }
      );
    }
    data.apiToken = encryptSecret(d.apiToken);
    data.accountEmail = account.email;
    data.accountName = account.name;
  }

  if (d.webhookSecret) data.webhookSecret = encryptSecret(d.webhookSecret);

  if (d.welcomeTemplate !== undefined) {
    let choice: WelcomeChoice | null = null;
    if (d.welcomeTemplate !== null) {
      // Only a template Vartify says is approved, with every {{n}} mapped.
      let templates: VartifyTemplate[];
      try {
        templates = await listVartifyTemplates();
      } catch (err) {
        const message = err instanceof VartifyError ? err.message : "Couldn't load templates from Vartify";
        return NextResponse.json({ error: message }, { status: 400 });
      }
      const template = templates.find((t) => t.name === d.welcomeTemplate);
      if (!template) return NextResponse.json({ error: "That template isn't approved in Vartify" }, { status: 400 });
      const vars = (d.welcomeTemplateVars ?? []).filter(isWelcomeVarField);
      if (vars.length !== template.variableCount) {
        return NextResponse.json({ error: `Choose a lead field for each of the template's ${template.variableCount} blanks` }, { status: 400 });
      }
      choice = { template: template.name, language: template.language, vars };
    }

    if (d.welcomeProduct) {
      const row = await db.whatsAppSettings.findUnique({ where: { id: SETTINGS_ID }, select: { welcomeByProduct: true } });
      const byProduct = parseWelcomeByProduct(row?.welcomeByProduct);
      if (choice) byProduct[d.welcomeProduct] = choice;
      else delete byProduct[d.welcomeProduct];
      data.welcomeByProduct = byProduct;
    } else {
      data.welcomeTemplate = choice?.template ?? null;
      data.welcomeTemplateLang = choice?.language ?? null;
      data.welcomeTemplateVars = choice?.vars ?? [];
    }
  }

  await db.whatsAppSettings.upsert({
    where: { id: SETTINGS_ID },
    create: { id: SETTINGS_ID, ...data },
    update: data,
  });

  return NextResponse.json(await snapshot());
}
