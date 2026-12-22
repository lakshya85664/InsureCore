// @vitest-environment jsdom
import { render, screen } from "@testing-library/react";
import React from "react";
import { it, expect } from "vitest";
import Status from "./app/status";
it("identifies status without relying on color", () => {
  render(<Status value="declined" />);
  expect(screen.getByText("declined").className).toContain("badge");
});
