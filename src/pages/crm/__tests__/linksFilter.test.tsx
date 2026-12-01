// BF_PORTAL_LINKS_FILTER_v1
import { describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen } from "@testing-library/react";
import LinksFilter, { asLinks } from "../LinksFilter";

describe("Missing links filter", () => {
  it("offers contact choices and clears", () => {
    const onChange = vi.fn();
    const { rerender } = render(<LinksFilter entity="contact" value="" onChange={onChange} style={{}} clearStyle={{}} />);
    fireEvent.change(screen.getByLabelText("Missing links"), { target: { value: "no_company" } });
    expect(onChange).toHaveBeenCalledWith("no_company");
    rerender(<LinksFilter entity="contact" value="no_company" onChange={onChange} style={{}} clearStyle={{}} />);
    fireEvent.click(screen.getByTestId("links-filter-clear"));
    expect(onChange).toHaveBeenLastCalledWith("");
  });
  it("keeps contact and company choices apart", () => {
    expect(asLinks("no_people", "contact")).toBe("");
    expect(asLinks("no_people", "company")).toBe("no_people");
  });
});
