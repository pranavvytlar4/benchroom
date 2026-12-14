"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import {
  ArrowDown,
  ArrowUp,
  GripVertical,
  Plus,
  ShieldCheck,
  Trash2,
} from "lucide-react";
import { StudioSelect } from "@/components/ui/studio-select";
import { reorderRoleList } from "@/lib/rbac";

interface RoleRecord {
  id: string;
  name: string;
  description: string | null;
  scopeType: "ORG" | "REGULATION" | "DEPARTMENT" | "BATCH" | "YEAR" | "SECTION";
  sortOrder?: number;
  isDefault: boolean;
  memberCount: number;
  permissions: string[];
}

interface RolesManagerProps {
  organizationId: string;
  initialRoles: RoleRecord[];
  availablePermissions: readonly string[];
  isPlatformOwner?: boolean;
}

export function RolesManager({
  organizationId,
  initialRoles,
  availablePermissions,
  isPlatformOwner = false,
}: RolesManagerProps) {
  const router = useRouter();
  const [roles, setRoles] = useState(initialRoles);
  const [newRoleName, setNewRoleName] = useState("");
  const [newRoleDesc, setNewRoleDesc] = useState("");
  const [newRoleScope, setNewRoleScope] =
    useState<RoleRecord["scopeType"]>("SECTION");
  const [newRolePerms, setNewRolePerms] = useState<string[]>([
    "VIEW_CONTENT",
    "UPLOAD_CONTENT",
  ]);
  const [message, setMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [reordering, setReordering] = useState(false);
  const [draggedRoleId, setDraggedRoleId] = useState<string | null>(null);
  const [dragOverRoleId, setDragOverRoleId] = useState<string | null>(null);

  const visibleRoles = roles.filter((r) => isPlatformOwner || r.name !== "Owner");
  const ownerRoles = roles.filter((r) => r.name === "Owner");
  const reorderableRoles = roles.filter((r) => r.name !== "Owner");

  async function persistRoleOrder(nextReorderable: RoleRecord[]) {
    const prevRoles = roles;
    setError(null);
    setMessage(null);
    setReordering(true);
    setRoles([...ownerRoles, ...nextReorderable]);

    try {
      const res = await fetch(`/api/org/${organizationId}/roles`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          orderedRoleIds: nextReorderable.map((r) => r.id),
        }),
      });
      const json = await res.json();
      if (!res.ok) {
        setRoles(prevRoles);
        setError(json.error || "Unable to update role positions.");
        return;
      }
      if (Array.isArray(json.roles)) {
        setRoles(json.roles as RoleRecord[]);
      }
      setMessage("Updated role position order.");
      router.refresh();
    } catch {
      setRoles(prevRoles);
      setError("Network error while saving role positions.");
    } finally {
      setReordering(false);
      setDraggedRoleId(null);
      setDragOverRoleId(null);
    }
  }

  function handleMoveRole(roleId: string, targetPositionIndex: number) {
    if (reordering) return;
    const nextOrder = reorderRoleList(
      reorderableRoles,
      roleId,
      targetPositionIndex
    );
    const unchanged = nextOrder.every(
      (r, idx) => r.id === reorderableRoles[idx]?.id
    );
    if (unchanged) return;
    void persistRoleOrder(nextOrder);
  }

  async function togglePermission(role: RoleRecord, perm: string) {
    setError(null);
    setMessage(null);
    const has = role.permissions.includes(perm);
    const nextPerms = has
      ? role.permissions.filter((p) => p !== perm)
      : [...role.permissions, perm];

    const res = await fetch(`/api/org/${organizationId}/roles/${role.id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ permissions: nextPerms }),
    });
    const json = await res.json();
    if (!res.ok) {
      setError(json.error || "Unable to update permission.");
      return;
    }
    setRoles((prev) =>
      prev.map((r) =>
        r.id === role.id ? { ...r, permissions: json.role.permissions } : r
      )
    );
    setMessage(`Updated permissions for ${role.name}.`);
  }

  async function handleCreateRole(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setMessage(null);
    const res = await fetch(`/api/org/${organizationId}/roles`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        name: newRoleName,
        description: newRoleDesc,
        scopeType: newRoleScope,
        permissions: newRolePerms,
      }),
    });
    const json = await res.json();
    if (!res.ok) {
      setError(json.error || "Unable to create custom role.");
      return;
    }
    setRoles((prev) => [...prev, { ...json.role, memberCount: 0 }]);
    setNewRoleName("");
    setNewRoleDesc("");
    setMessage(`Created custom role "${json.role.name}".`);
    router.refresh();
  }

  async function handleDeleteRole(roleId: string) {
    setError(null);
    const res = await fetch(`/api/org/${organizationId}/roles/${roleId}`, {
      method: "DELETE",
    });
    const json = await res.json();
    if (!res.ok) {
      setError(json.error || "Unable to delete role.");
      return;
    }
    setRoles((prev) => prev.filter((r) => r.id !== roleId));
  }

  return (
    <div className="space-y-8">
      <div>
        <h1 className="text-2xl font-bold tracking-tight">
          Roles &amp; Permissions
        </h1>
        <p className="text-sm text-slate-600 dark:text-slate-400">
          Customize default college roles, edit institutional hierarchy order,
          and create scoped custom roles.
        </p>
      </div>

      {error && (
        <div className="rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700 dark:border-red-900/50 dark:bg-red-950/40 dark:text-red-300">
          {error}
        </div>
      )}
      {message && (
        <div className="rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm text-emerald-700 dark:border-emerald-900/50 dark:bg-emerald-950/40 dark:text-emerald-300">
          {message}
        </div>
      )}

      <section className="rounded-2xl border border-slate-200 bg-white p-6 dark:border-slate-800 dark:bg-slate-900">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <ShieldCheck className="h-5 w-5 text-indigo-600" />
            <h2 className="text-base font-semibold">Permission Matrix</h2>
          </div>
          <span className="text-[11px] text-ink-muted">
            Ordered by position · Use arrows, selector, or drag to edit role order
          </span>
        </div>

        <div className="mt-4 overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead>
              <tr className="border-b border-slate-200 dark:border-slate-800">
                <th className="py-2 pr-3 font-semibold">Position</th>
                <th className="py-2 pr-4 font-semibold">Role</th>
                <th className="py-2 pr-4 font-semibold">Scope</th>
                {availablePermissions.map((perm) => (
                  <th
                    key={perm}
                    className="px-2 py-2 text-center font-mono text-[10px]"
                  >
                    {perm.replace(/_/g, " ")}
                  </th>
                ))}
                <th className="py-2 pl-2" />
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
              {visibleRoles.map((role) => {
                const isFixedOwner = role.name === "Owner";
                const positionIdx = reorderableRoles.findIndex(
                  (r) => r.id === role.id
                );
                const isDragTarget =
                  !isFixedOwner &&
                  draggedRoleId !== null &&
                  draggedRoleId !== role.id &&
                  dragOverRoleId === role.id;

                return (
                  <tr
                    key={role.id}
                    draggable={!isFixedOwner && !reordering}
                    onDragStart={() => {
                      if (!isFixedOwner) setDraggedRoleId(role.id);
                    }}
                    onDragOver={(e) => {
                      if (!isFixedOwner && draggedRoleId && draggedRoleId !== role.id) {
                        e.preventDefault();
                        setDragOverRoleId(role.id);
                      }
                    }}
                    onDragLeave={() => {
                      if (dragOverRoleId === role.id) setDragOverRoleId(null);
                    }}
                    onDrop={(e) => {
                      e.preventDefault();
                      if (!isFixedOwner && draggedRoleId && positionIdx >= 0) {
                        handleMoveRole(draggedRoleId, positionIdx);
                      }
                    }}
                    onDragEnd={() => {
                      setDraggedRoleId(null);
                      setDragOverRoleId(null);
                    }}
                    className={
                      isDragTarget
                        ? "bg-accent/10 ring-1 ring-inset ring-accent/40"
                        : undefined
                    }
                  >
                    <td className="py-3 pr-3 whitespace-nowrap">
                      {isFixedOwner ? (
                        <span className="inline-flex items-center rounded-md bg-amber-500/15 px-2 py-0.5 font-mono text-[11px] font-semibold text-amber-400">
                          0 · Fixed
                        </span>
                      ) : (
                        <div className="inline-flex items-center gap-1">
                          <span
                            title="Drag row to reorder"
                            className="cursor-grab text-slate-400 hover:text-slate-600 active:cursor-grabbing dark:hover:text-slate-200"
                          >
                            <GripVertical className="h-3.5 w-3.5" />
                          </span>
                          <select
                            aria-label={`Position for ${role.name}`}
                            disabled={reordering}
                            value={positionIdx + 1}
                            onChange={(e) =>
                              handleMoveRole(role.id, Number(e.target.value) - 1)
                            }
                            className="h-7 rounded-md border border-slate-200 bg-white px-1.5 font-mono text-[11px] font-medium text-ink disabled:opacity-50 dark:border-slate-700 dark:bg-slate-950"
                          >
                            {reorderableRoles.map((_, optIdx) => (
                              <option key={optIdx + 1} value={optIdx + 1}>
                                #{optIdx + 1}
                              </option>
                            ))}
                          </select>
                          <button
                            type="button"
                            aria-label={`Move ${role.name} up`}
                            disabled={reordering || positionIdx <= 0}
                            onClick={() => handleMoveRole(role.id, positionIdx - 1)}
                            className="rounded border border-slate-200 p-1 text-slate-600 hover:bg-slate-100 disabled:cursor-not-allowed disabled:opacity-35 dark:border-slate-700 dark:text-slate-300 dark:hover:bg-slate-800"
                          >
                            <ArrowUp className="h-3 w-3" />
                          </button>
                          <button
                            type="button"
                            aria-label={`Move ${role.name} down`}
                            disabled={
                              reordering ||
                              positionIdx < 0 ||
                              positionIdx >= reorderableRoles.length - 1
                            }
                            onClick={() => handleMoveRole(role.id, positionIdx + 1)}
                            className="rounded border border-slate-200 p-1 text-slate-600 hover:bg-slate-100 disabled:cursor-not-allowed disabled:opacity-35 dark:border-slate-700 dark:text-slate-300 dark:hover:bg-slate-800"
                          >
                            <ArrowDown className="h-3 w-3" />
                          </button>
                        </div>
                      )}
                    </td>
                    <td className="py-3 pr-4 font-medium">
                      {role.name}
                      <span className="ml-1.5 text-[10px] text-slate-400">
                        ({role.memberCount})
                      </span>
                      {role.name === "Owner" && (
                        <span className="ml-1.5 rounded-full bg-amber-500/15 px-1.5 py-0.5 text-[10px] font-medium text-amber-400">
                          Locked · vytlapranav@gmail.com
                        </span>
                      )}
                    </td>
                    <td className="py-3 pr-4 font-mono text-[11px] text-slate-500">
                      {role.scopeType}
                    </td>
                    {availablePermissions.map((perm) => {
                      const checked = role.permissions.includes(perm);
                      const locked =
                        role.name === "Owner" ||
                        (role.name === "Admin" && perm === "MANAGE_ROLES");
                      return (
                        <td key={perm} className="px-2 py-3 text-center">
                          <input
                            type="checkbox"
                            checked={checked}
                            disabled={locked}
                            onChange={() => void togglePermission(role, perm)}
                            className="h-4 w-4 rounded border-slate-300 accent-indigo-600 disabled:cursor-not-allowed disabled:opacity-50"
                          />
                        </td>
                      );
                    })}
                    <td className="py-3 pl-2 text-right">
                      {!role.isDefault && (
                        <button
                          type="button"
                          onClick={() => void handleDeleteRole(role.id)}
                          className="rounded p-1 text-red-600 hover:bg-red-50 dark:hover:bg-red-950/40"
                          title="Delete custom role"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      )}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </section>

      <form
        onSubmit={handleCreateRole}
        className="max-w-2xl space-y-4 rounded-2xl border border-slate-200 bg-white p-6 dark:border-slate-800 dark:bg-slate-900"
      >
        <h2 className="text-base font-semibold">Create Custom Role</h2>
        <div className="grid gap-3 sm:grid-cols-2">
          <div>
            <label className="block text-xs font-medium">Role Name *</label>
            <input
              required
              value={newRoleName}
              onChange={(e) => setNewRoleName(e.target.value)}
              placeholder="e.g. Lab Assistant"
              className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-950"
            />
          </div>
          <div>
            <label className="block text-xs font-medium">Scope</label>
            <StudioSelect
              value={newRoleScope}
              onChange={(e) =>
                setNewRoleScope(e.target.value as RoleRecord["scopeType"])
              }
              className="mt-1 w-full"
            >
              <option value="ORG">Whole Organization</option>
              <option value="REGULATION">Regulation</option>
              <option value="DEPARTMENT">Department</option>
              <option value="BATCH">Batch</option>
              <option value="YEAR">Year</option>
              <option value="SECTION">Section</option>
            </StudioSelect>
          </div>
        </div>

        <div>
          <label className="block text-xs font-medium">Description</label>
          <input
            value={newRoleDesc}
            onChange={(e) => setNewRoleDesc(e.target.value)}
            placeholder="Optional description"
            className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-950"
          />
        </div>

        <div>
          <label className="block text-xs font-medium">Permissions</label>
          <div className="mt-2 flex flex-wrap gap-2">
            {availablePermissions.map((perm) => {
              const active = newRolePerms.includes(perm);
              return (
                <button
                  key={perm}
                  type="button"
                  onClick={() =>
                    setNewRolePerms((prev) =>
                      active
                        ? prev.filter((p) => p !== perm)
                        : [...prev, perm]
                    )
                  }
                  className={`rounded-lg border px-2.5 py-1 font-mono text-[11px] ${
                    active
                      ? "border-indigo-600 bg-indigo-50 text-indigo-700 dark:bg-indigo-950 dark:text-indigo-300"
                      : "border-slate-200 text-slate-500 dark:border-slate-700"
                  }`}
                >
                  {perm}
                </button>
              );
            })}
          </div>
        </div>

        <button
          type="submit"
          className="inline-flex items-center gap-1.5 rounded-xl bg-indigo-600 px-4 py-2 text-xs font-semibold text-white hover:bg-indigo-500"
        >
          <Plus className="h-4 w-4" /> Create Role
        </button>
      </form>
    </div>
  );
}
