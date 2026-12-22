import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
import { Button } from "@/components/ui/button";
import { Field, Input } from "@/components/ui/input";
import { PriceTag } from "@/components/ui/price";
import { RatingInput, RatingStars } from "@/components/ui/rating";
import { StatusBadge } from "@/components/ui/status-badge";
import { ColumnChart } from "@/components/ui/column-chart";
import { I18nProvider } from "@/lib/i18n";

const withI18n = (ui: React.ReactElement) => render(<I18nProvider>{ui}</I18nProvider>);

describe("Button", () => {
  it("is disabled and busy while loading", async () => {
    const onClick = vi.fn();
    render(<Button loading onClick={onClick}>Save</Button>);
    const btn = screen.getByRole("button", { name: "Save" });
    expect(btn).toBeDisabled();
    expect(btn).toHaveAttribute("aria-busy", "true");
    await userEvent.click(btn);
    expect(onClick).not.toHaveBeenCalled();
  });
});

describe("Field", () => {
  it("links label, control and error for assistive tech", () => {
    render(<Field label="Email" error="Enter a valid email address">{(p) => <Input {...p} />}</Field>);
    const input = screen.getByLabelText("Email");
    expect(input).toHaveAttribute("aria-invalid", "true");
    expect(input).toHaveAccessibleDescription("Enter a valid email address");
    expect(screen.getByRole("alert")).toHaveTextContent("Enter a valid email address");
  });
});

describe("PriceTag", () => {
  it("formats santim as ETB and shows the discount", () => {
    withI18n(<PriceTag cents={185000} compareAt={250000} />);
    expect(screen.getByText("1,850.00 ETB")).toBeInTheDocument();
    expect(screen.getByText("2,500.00 ETB")).toBeInTheDocument();
    expect(screen.getByText("−26%")).toBeInTheDocument();
  });
});

describe("StatusBadge", () => {
  it("translates known statuses", () => {
    withI18n(<StatusBadge status="PENDING_PAYMENT" />);
    expect(screen.getByText("Awaiting payment")).toBeInTheDocument();
  });
  it("falls back to a readable label for unknown statuses", () => {
    withI18n(<StatusBadge status="ON_HOLD" />);
    expect(screen.getByText("on hold")).toBeInTheDocument();
  });
});

describe("Rating", () => {
  it("describes the score for screen readers", () => {
    render(<RatingStars value={4.4} count={12} />);
    expect(screen.getByLabelText("Rated 4.4 out of 5 from 12 reviews")).toBeInTheDocument();
  });
  it("lets keyboard and pointer users pick a score", async () => {
    const onChange = vi.fn();
    render(<RatingInput value={3} onChange={onChange} />);
    await userEvent.click(screen.getByLabelText("5 stars"));
    expect(onChange).toHaveBeenCalledWith(5);
  });
});

describe("ColumnChart", () => {
  const data = [
    { key: "a", label: "1 Dec", value: 10000, detail: "1 order" },
    { key: "b", label: "2 Dec", value: 30000, detail: "2 orders" },
  ];
  it("exposes every value to screen readers and offers a table view", async () => {
    render(<ColumnChart title="Revenue" data={data} format={(v) => `${v / 100} ETB`} axisDivisor={100} />);
    expect(screen.getByRole("button", { name: "2 Dec: 300 ETB, 2 orders" })).toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: /Table/ }));
    expect(screen.getByRole("table")).toHaveTextContent("1 Dec");
    expect(screen.getByRole("table")).toHaveTextContent("300 ETB · 2 orders");
  });
});
