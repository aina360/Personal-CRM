import { NextRequest, NextResponse } from "next/server";
import { db } from "@/lib/db";
import { getCurrentUser } from "@/lib/auth";
import { dateFromKey, istDateKey, keyFromDate } from "@/lib/attendance";
import { getAttendancePolicy } from "@/lib/attendance-settings";
import { adminAttendanceAccessScope } from "@/lib/attendance-query";
import { latestStart, memberMonth, monthDays } from "@/lib/attendance-month";

/** Every member's month, day by day, for Admin → Attendance → Monthly report. Admins see everyone, a Department Admin their own department. */
export async function GET(req: NextRequest) {
  const user = await getCurrentUser();
  if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const scope = await adminAttendanceAccessScope(user);
  if (scope === null) return NextResponse.json({ error: "Forbidden" }, { status: 403 });

  const today = istDateKey();
  const month = req.nextUrl.searchParams.get("month") ?? today.slice(0, 7);
  if (!/^20\d{2}-(0[1-9]|1[0-2])$/.test(month)) return NextResponse.json({ error: "Choose a month." }, { status: 400 });
  const days = monthDays(month);
  const date = { gte: dateFromKey(days[0]), lte: dateFromKey(days[days.length - 1]) };

  const [policy, holidayRows, members] = await Promise.all([
    getAttendancePolicy(),
    db.holiday.findMany({ where: { date } }),
    db.user.findMany({
      where: {
        // Someone blocked since still belongs in a month they worked.
        OR: [{ isActive: true }, { attendance: { some: { date } } }],
        ...(scope !== "all" && { departmentId: scope.departmentId }),
      },
      select: {
        id: true,
        name: true,
        surname: true,
        createdAt: true,
        dateOfJoining: true,
        department: { select: { id: true, name: true } },
        attendance: {
          where: { date },
          select: { date: true, checkIn: true, checkOut: true, workedMinutes: true, status: true, approvalStatus: true },
        },
        leaves: { where: { date }, select: { date: true, type: true, reason: true } },
      },
      orderBy: [{ name: "asc" }, { surname: "asc" }],
    }),
  ]);
  const holidays = new Map(holidayRows.map((h) => [keyFromDate(h.date), h.name]));

  return NextResponse.json({
    month,
    today,
    /** Late arrivals can only be told once a full-day shift is set up. */
    tracksLate: latestStart(policy) !== null,
    members: members.map((m) => ({
      id: m.id,
      name: [m.name, m.surname].filter(Boolean).join(" "),
      department: m.department,
      hasAttendance: m.attendance.length > 0 || m.leaves.length > 0,
      ...memberMonth({
        month,
        today,
        joined: m.dateOfJoining ? keyFromDate(m.dateOfJoining) : istDateKey(m.createdAt),
        policy,
        holidays,
        records: new Map(m.attendance.map((a) => [keyFromDate(a.date), a])),
        leaves: new Map(m.leaves.map((l) => [keyFromDate(l.date), { type: l.type, reason: l.reason }])),
      }),
    })),
  });
}
