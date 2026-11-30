import { describe, expect, it } from "vitest";
import { describePerson, filledPeople, MAX_PEOPLE_PER_FIELD, peopleProblem } from "./form-fields";
import { generateStandaloneFormHtml } from "./forms/standalone-export";

const field = { label: "Team & Founders", required: true };
const photo = { fileName: "asha.jpg", dataUrl: "data:image/jpeg;base64,AAAA" };

describe("filledPeople", () => {
  it("drops blank rows and ignores anything that isn't a row", () => {
    const rows = filledPeople([{ name: "", link: " ", files: [] }, null, "x", { name: " Asha ", files: [photo, { nope: true }] }]);
    expect(rows).toEqual([{ name: "Asha", link: "", files: [photo] }]);
    expect(filledPeople("not a list")).toEqual([]);
  });

  it("strips the characters that separate stored entries from names", () => {
    expect(filledPeople([{ name: "Asha\n2. Fake | Name" }])[0].name).toBe("Asha 2. Fake   Name");
  });
});

describe("peopleProblem", () => {
  const check = (rows: unknown, required = true) => peopleProblem({ ...field, required }, filledPeople(rows));

  it("accepts a name with a photo, or a name with a link", () => {
    expect(check([{ name: "Asha", files: [photo] }, { name: "Ravi", link: "https://drive.google.com/x" }])).toBeNull();
  });

  it("is only required when the field is", () => {
    expect(check([], true)).toContain("is required");
    expect(check([], false)).toBeNull();
  });

  it("needs a name with each photo, and a photo or link with each name", () => {
    expect(check([{ files: [photo] }])).toContain("add a name");
    expect(check([{ name: "Asha" }])).toContain("add a photo or a link");
  });

  it("rejects script links and too many people", () => {
    expect(check([{ name: "Asha", link: "javascript:alert(1)" }])).toContain("http://");
    expect(check(Array.from({ length: MAX_PEOPLE_PER_FIELD + 1 }, () => ({ name: "A", files: [photo] })))).toContain("up to");
  });
});

describe("describePerson", () => {
  it("lists the files and the link after the name", () => {
    expect(describePerson(0, { name: "Asha", link: "https://x.test" }, ["asha.jpg"])).toBe("1. Asha: asha.jpg, https://x.test");
  });
});

describe("standalone export", () => {
  it("ships JavaScript that parses, with the PEOPLE block included", () => {
    const html = generateStandaloneFormHtml(
      {
        title: "T",
        description: null,
        slug: "s",
        fields: [
          {
            id: "f1",
            type: "PEOPLE",
            label: "Team & Founders",
            placeholder: null,
            helpText: null,
            required: true,
            options: null,
            minLength: null,
            maxLength: null,
            minValue: null,
            maxValue: null,
            pattern: null,
            currencySymbol: null,
            conditionFieldId: null,
            conditionOperator: null,
            conditionValue: null,
          },
        ],
      },
      "https://crm.example.test"
    );
    const script = html.split("<script>")[1].split("</script>")[0];
    expect(() => new Function(script)).not.toThrow();
    expect(script).toContain("renderPeople");
    expect(script).toContain("/^https?:\\/\\/\\S+$/i");
  });
});
