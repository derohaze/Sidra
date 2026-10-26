import { createFileRoute } from "@tanstack/react-router";
import { Compass, FolderTree, Pencil, Star } from "lucide-react";

import { AdminActionForm, AdminApiTablePage, AdminPageFrame } from "@/components/console/AdminApiPage";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";

export const Route = createFileRoute("/_console/discovery")({ component: DiscoveryPage });

function DiscoveryPage() {
  return (
    <AdminPageFrame
      title="Discovery"
      description="Review guild submissions, manage public listings and update discovery categories."
    >
      <Tabs defaultValue="applications" className="min-w-0">
        <TabsList className="no-scrollbar h-9 w-full justify-start gap-0.5 overflow-x-auto rounded-lg bg-muted/60 p-0.5">
          {[
            ["applications", "Pending applications"],
            ["listings", "Listings"],
            ["categories", "Categories"],
            ["tools", "Listing tools"],
          ].map(([value, label]) => (
            <TabsTrigger
              key={value}
              value={value}
              className="h-8 shrink-0 rounded-md px-2.5 text-[14px] data-[state=active]:bg-card data-[state=active]:shadow-card"
            >
              {label}
            </TabsTrigger>
          ))}
        </TabsList>

        <TabsContent value="applications" className="mt-3">
          <AdminApiTablePage
            embedded
            title="Pending applications"
            description="Guild discovery submissions waiting for review."
            endpoint="/discovery/applications"
            recordsKey="applications"
            icon={Compass}
            columns={[
              { key: "guild_id", label: "Guild ID" },
              { key: "guild_name", label: "Guild" },
              { key: "guild_owner_username", label: "Owner" },
              { key: "description", label: "Description" },
              { key: "applied_at", label: "Applied" },
            ]}
            rowActions={[
              {
                label: "Approve",
                method: "PATCH",
                endpoint: (record) =>
                  `/discovery/applications/${encodeURIComponent(String(record.guild_id))}`,
                body: () => ({ status: "approved" }),
              },
              {
                label: "Reject",
                method: "PATCH",
                endpoint: (record) =>
                  `/discovery/applications/${encodeURIComponent(String(record.guild_id))}`,
                body: () => ({ status: "rejected", reason: "other" }),
                confirm: "Reject this discovery application?",
              },
            ]}
          />
        </TabsContent>

        <TabsContent value="listings" className="mt-3">
          <AdminApiTablePage
            embedded
            title="Listed guilds"
            description="Guilds currently visible in discovery."
            endpoint="/discovery/listings"
            recordsKey="listings"
            icon={Star}
            columns={[
              { key: "guild_id", label: "Guild ID" },
              { key: "guild_name", label: "Guild" },
              { key: "guild_owner_username", label: "Owner" },
              { key: "category_type", label: "Category" },
              { key: "approved_at", label: "Approved" },
            ]}
            rowActions={[
              {
                label: "Remove",
                method: "DELETE",
                endpoint: (record) =>
                  `/discovery/listings/${encodeURIComponent(String(record.guild_id))}`,
                body: () => ({ reason: "other" }),
                confirm: "Remove this guild from discovery?",
              },
            ]}
          />
        </TabsContent>

        <TabsContent value="categories" className="mt-3">
          <AdminApiTablePage
            embedded
            title="Discovery categories"
            description="Category identifiers available to the discovery service."
            endpoint="/discovery/categories"
            recordsKey="categories"
            icon={FolderTree}
            columns={[
              { key: "id", label: "Category ID" },
              { key: "name", label: "Category" },
            ]}
          />
        </TabsContent>

        <TabsContent value="tools" className="mt-3">
          <div className="grid gap-3 xl:grid-cols-2">
            <AdminActionForm
              title="Update listing details"
              description="Change the public description, category, language or tags for one listing."
              icon={Pencil}
              endpoint={(values) =>
                `/discovery/listings/${encodeURIComponent(values.guild_id)}`
              }
              method="PATCH"
              fields={[
                { name: "guild_id", label: "Guild ID", required: true },
                { name: "description", label: "Description", type: "textarea" },
                { name: "category_type", label: "Category ID", type: "number" },
                { name: "primary_language", label: "Primary language", placeholder: "For example, en" },
                { name: "custom_tags", label: "Tags", type: "textarea", placeholder: "One tag per line" },
              ]}
              submitLabel="Save listing"
              buildBody={(values) => ({
                ...(values.description ? { description: values.description } : {}),
                ...(values.category_type ? { category_type: Number(values.category_type) } : {}),
                ...(values.primary_language ? { primary_language: values.primary_language } : {}),
                ...(values.custom_tags
                  ? {
                      custom_tags: values.custom_tags
                        .split(/[\n,]/)
                        .map((tag) => tag.trim())
                        .filter(Boolean),
                    }
                  : {}),
              })}
            />
            <AdminActionForm
              title="Update category for many listings"
              description="Apply one category identifier to every guild ID listed below."
              icon={FolderTree}
              endpoint="/discovery/listings"
              method="PATCH"
              fields={[
                {
                  name: "guild_ids",
                  label: "Guild IDs",
                  type: "textarea",
                  placeholder: "Enter one ID per line",
                  required: true,
                },
                {
                  name: "category_type",
                  label: "Category identifier",
                  type: "number",
                  required: true,
                },
              ]}
              submitLabel="Update categories"
              buildBody={(values) => ({
                guild_ids: values.guild_ids
                  .split(/[\n,]/)
                  .map((value) => value.trim())
                  .filter(Boolean),
                category_type: Number(values.category_type),
              })}
              confirm="Change the discovery category for all listed guilds?"
            />
          </div>
        </TabsContent>
      </Tabs>
    </AdminPageFrame>
  );
}
