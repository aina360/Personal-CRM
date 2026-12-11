/** Departments are admin-named, so "the CRM department" is the one(s) with "crm" in the name or slug. */
export function pickCrmDepartmentIds(departments: { id: string; name: string; slug: string }[]): string[] {
  return departments.filter((d) => /crm/i.test(d.name) || /crm/i.test(d.slug)).map((d) => d.id);
}
