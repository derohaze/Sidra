import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

import { ConfigurationEditor } from "@/components/console/ConfigurationEditor";

describe("configuration editor", () => {
  it("lets admins add a missing writable nested setting and hides read-only fields", () => {
    const onChange = vi.fn();
    const value = {
      app_public: {
        registration: { mode: "open" },
        single_community_guild_id: "123",
      },
    };

    render(
      <ConfigurationEditor
        value={value}
        onChange={onChange}
        allowedKeysByPath={{
          "": ["app_public"],
          app_public: ["registration"],
          "app_public.registration": ["mode", "collect_date_of_birth"],
        }}
      />,
    );

    expect(screen.queryByLabelText(/single community guild id/i)).not.toBeInTheDocument();
    fireEvent.click(screen.getByLabelText("Select Registration setting"));
    fireEvent.click(screen.getByRole("option", { name: /collect date of birth/i }));
    fireEvent.click(screen.getByRole("button", { name: "Add" }));

    expect(onChange).toHaveBeenLastCalledWith({
      app_public: {
        registration: { mode: "open", collect_date_of_birth: "" },
        single_community_guild_id: "123",
      },
    });
  });

  it("resets nullable settings to the server default", () => {
    const onChange = vi.fn();

    render(
      <ConfigurationEditor
        value={{ app_public: { branding: { theme_color: "#aabbcc" } } }}
        onChange={onChange}
        allowedKeysByPath={{
          "": ["app_public"],
          app_public: ["branding"],
          "app_public.branding": ["theme_color"],
        }}
        resettableKeysByPath={{ "app_public.branding": ["theme_color"] }}
      />,
    );

    fireEvent.click(screen.getByRole("button", { name: "Reset Theme Color to default" }));

    expect(onChange).toHaveBeenLastCalledWith({
      app_public: { branding: { theme_color: null } },
    });
  });

  it("keeps writable paths available inside object arrays", () => {
    const onChange = vi.fn();

    render(
      <ConfigurationEditor
        value={{ integrations: { bluesky: { keys: [{ kid: "active-key" }] } } }}
        onChange={onChange}
        allowedKeysByPath={{
          "": ["integrations"],
          integrations: ["bluesky"],
          "integrations.bluesky": ["keys"],
          "integrations.bluesky.keys[]": ["kid", "private_key"],
        }}
      />,
    );

    fireEvent.click(screen.getByLabelText("Select Entry 1 setting"));
    fireEvent.click(screen.getByRole("option", { name: /private key/i }));
    fireEvent.click(screen.getByRole("button", { name: "Add" }));

    expect(onChange).toHaveBeenLastCalledWith({
      integrations: { bluesky: { keys: [{ kid: "active-key", private_key: "" }] } },
    });
  });
});
