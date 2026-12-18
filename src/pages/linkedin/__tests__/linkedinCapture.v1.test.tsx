import { describe, expect, it, vi } from "vitest";
import { render, screen } from "@testing-library/react";
import LinkedInCapturePage from "../LinkedInCapturePage";

const post = vi.fn();
vi.mock("@/api", () => ({ api: { post } }));

describe("Retired capture bookmarks", () => {
  it.each([{ name:"Example",company:"Firm" },{list:[{name:"Example"}],page:"search"}])("cannot auto-save or enroll %o", data => {
    window.location.hash = encodeURIComponent(JSON.stringify(data));
    render(<LinkedInCapturePage/>);
    expect(screen.getByRole("link")).toHaveAttribute("href", "/silo/bi/marketing?tab=acquisition");
    expect(post).not.toHaveBeenCalled();
    expect(screen.queryByText(/Example/)).toBeNull();
  });
});
