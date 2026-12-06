import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { LoginForm } from "@/features/auth/login-form";
import { AppSidebar } from "@/components/layout/app-sidebar";
import { EmptyState } from "@/components/ui/empty-state";
import { ErrorState } from "@/components/ui/error-state";
import { ConfirmDialog } from "@/components/ui/confirm-dialog";
import { ToastProvider, useSuccessToast } from "@/components/ui/success-toast";

vi.mock("next/navigation", () => ({
  usePathname: () => "/dashboard",
}));

describe("login page", () => {
  it("renders the Super Admin sign-in form", () => {
    render(<LoginForm />);
    expect(screen.getByLabelText("User ID")).toBeInTheDocument();
    expect(screen.getByLabelText("Password")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Sign in" })).toBeEnabled();
  });

  it("validates required fields before submitting", async () => {
    render(<LoginForm />);
    fireEvent.click(screen.getByRole("button", { name: "Sign in" }));
    expect(await screen.findByText("Enter your User ID.")).toBeInTheDocument();
    expect(screen.getByText("Enter your password.")).toBeInTheDocument();
  });

  it("toggles password visibility", () => {
    render(<LoginForm />);
    const password = screen.getByLabelText("Password");
    expect(password).toHaveAttribute("type", "password");
    fireEvent.click(screen.getByRole("button", { name: "Show password" }));
    expect(password).toHaveAttribute("type", "text");
  });
});

describe("shell and shared states", () => {
  it("renders sidebar navigation", () => {
    render(<AppSidebar />);
    expect(screen.getByRole("navigation", { name: "Administration" })).toBeInTheDocument();
    expect(screen.getByText("Dashboard")).toBeInTheDocument();
    expect(screen.getByText("Users")).toBeInTheDocument();
    expect(screen.getByText("Political Parties")).toBeInTheDocument();
    expect(screen.getByText("Settings")).toBeInTheDocument();
    expect(screen.getAllByText("Super Admin").length).toBeGreaterThan(0);
  });

  it("renders empty and error states", () => {
    render(<EmptyState />);
    expect(screen.getByText("No records found")).toBeInTheDocument();
    render(<ErrorState onRetry={() => undefined} />);
    expect(screen.getByText("Unable to load page")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Try again" })).toBeInTheDocument();
  });

  it("renders confirmation dialog and success toast", async () => {
    HTMLDialogElement.prototype.showModal = vi.fn();
    HTMLDialogElement.prototype.close = vi.fn();

    function Probe() {
      const { showSuccess } = useSuccessToast();
      return (
        <button type="button" onClick={() => showSuccess("User details updated successfully.")}>
          Notify
        </button>
      );
    }

    render(
      <ToastProvider>
        <ConfirmDialog
          open
          title="Delete this user?"
          message="This account will be removed from active user management. Historical submissions and associated records will be preserved."
          confirmLabel="Delete user"
          onCancel={() => undefined}
          onConfirm={() => undefined}
        />
        <Probe />
      </ToastProvider>,
    );

    expect(screen.getByText("Delete this user?")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Notify" }));
    expect(await screen.findByText(/User details updated successfully/)).toBeInTheDocument();
  });
});
