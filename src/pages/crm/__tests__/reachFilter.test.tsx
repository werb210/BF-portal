// BF_PORTAL_CRM_REACH_FILTER_v1
import { describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen } from "@testing-library/react";
import ReachFilter, { asReach } from "../ReachFilter";

describe("Reach filter", () => {
  it("offers the email / phone choices and clears", () => {
    const onChange = vi.fn();
    const { rerender } = render(<ReachFilter value="" onChange={onChange} style={{}} clearStyle={{}} />);
    fireEvent.change(screen.getByLabelText("Reach"), { target: { value: "neither" } });
    expect(onChange).toHaveBeenCalledWith("neither");
    rerender(<ReachFilter value="neither" onChange={onChange} style={{}} clearStyle={{}} />);
    fireEvent.click(screen.getByTestId("reach-filter-clear"));
    expect(onChange).toHaveBeenLastCalledWith("");
    expect(asReach("bogus")).toBe("");
  });
});
