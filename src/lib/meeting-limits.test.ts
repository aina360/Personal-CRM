import { describe, expect, it } from "vitest";
import { MEETING_LIMITS, meetingLengthError } from "./meeting-limits";

describe("meetingLengthError", () => {
  it("accepts long meeting minutes", () => {
    expect(meetingLengthError({ title: "Training", description: "a".repeat(6000), location: null })).toBeNull();
  });
  it("accepts every field exactly at its limit", () => {
    expect(
      meetingLengthError({
        title: "a".repeat(MEETING_LIMITS.title),
        description: "a".repeat(MEETING_LIMITS.description),
        location: "a".repeat(MEETING_LIMITS.location),
      })
    ).toBeNull();
  });
  it("names the field that is too long", () => {
    expect(meetingLengthError({ description: "a".repeat(15001) })).toBe(
      "Agenda / notes is too long: 15,001 of 15,000 characters allowed."
    );
    expect(meetingLengthError({ location: "a".repeat(501) })).toContain("Location or link");
    expect(meetingLengthError({ title: "a".repeat(192) })).toContain("Title");
  });
});
