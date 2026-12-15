"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  Check,
  Copy,
  Link2,
  Mail,
  MailPlus,
  RefreshCw,
  Search,
  Send,
  Upload,
  Users,
  X,
  XCircle,
} from "lucide-react";
import { AddFacultyPanel } from "@/components/add-faculty-panel";
import { AcademicScopeSelectors } from "@/components/academic-scope-selectors";
import { AddStudentsPanel } from "@/components/add-students-panel";
import { StudioSelect } from "@/components/ui/studio-select";
import {
  getInitialFormAcademicScope,
  matchesAcademicScopeFilter,
  type AcademicScopeSelection,
  type SectionHierarchyOption,
} from "@/lib/academic-hierarchy";
import { parseBulkEmails } from "@/lib/email-parser";
import {
  isOrgGovernanceRole,
  isPlatformOwnerEmail,
  isPlatformOwnerOnlyRecord,
  isSectionRestrictedStudentRole,
} from "@/lib/rbac";

export interface MemberDepartmentRoleItem {
  departmentId: string;
  departmentCode?: string;
  regulationName?: string;
  roleId: string;
  roleName: string;
}

interface MemberItem {
  id: string;
  userId: string;
  name: string;
  username: string | null;
  email: string;
  roleId: string;
  roleName: string;
  scopeType?: string;
  scopeId?: string | null;
  departmentId?: string | null;
  departmentIds?: string[];
  departmentRoles?: MemberDepartmentRoleItem[];
  batchId?: string | null;
  yearId?: string | null;
  sectionId?: string | null;
  departmentLabel?: string | null;
  rollNumber: string | null;
  employeeId: string | null;
  status: string;
  sectionLabel: string | null;
}

interface DepartmentOption {
  id: string;
  code: string;
  name: string;
  regulationName?: string;
  label: string;
}

interface RoleOption {
  id: string;
  name: string;
  scopeType: "ORG" | "REGULATION" | "DEPARTMENT" | "BATCH" | "YEAR" | "SECTION";
}

interface InviteLinkItem {
  id: string;
  token: string;
  label: string | null;
  roleName: string;
  scopeType: string;
  expiresAt: string | null;
  maxUses: number | null;
  usedCount: number;
  active: boolean;
}

interface EmailInviteItem {
  id: string;
  email: string;
  roleName: string;
  effectiveStatus: string;
  expiresAt: string;
  errorMessage: string | null;
}

interface MembersManagerProps {
  organizationId: string;
  initialMembers: MemberItem[];
  roles: RoleOption[];
  departments?: DepartmentOption[];
  viewerScopeType?: string;
  sections: SectionHierarchyOption[];
  initialInviteLinks: InviteLinkItem[];
  initialEmailInvites: EmailInviteItem[];
  canInvite: boolean;
  canManageMembers: boolean;
  isPlatformOwner?: boolean;
  defaultTab?: "members" | "faculty" | "students" | "links" | "emails";
  defaultSectionFilter?: string;
}

export function MembersManager({
  organizationId,
  initialMembers,
  roles,
  departments = [],
  viewerScopeType = "ORG",
  sections,
  initialInviteLinks,
  initialEmailInvites,
  canInvite,
  canManageMembers,
  isPlatformOwner = false,
  defaultTab = "members",
  defaultSectionFilter = "",
}: MembersManagerProps) {
  const router = useRouter();
  const [tab, setTab] = useState<
    "members" | "faculty" | "students" | "links" | "emails"
  >(defaultTab);
  const [members, setMembers] = useState(initialMembers);
  const [links, setLinks] = useState(initialInviteLinks);
  const [emailInvites, setEmailInvites] = useState(initialEmailInvites);

  // Members search
  const defaultSecObj = defaultSectionFilter
    ? sections.find((s) => s.id === defaultSectionFilter)
    : undefined;
  const [searchQuery, setSearchQuery] = useState("");
  const [memberScopeFilter, setMemberScopeFilter] =
    useState<AcademicScopeSelection>({
      departmentId: defaultSecObj?.departmentId ?? "",
      batchId: defaultSecObj?.batchId ?? "",
      yearId: defaultSecObj?.yearId ?? "",
      sectionId: defaultSectionFilter,
    });

  // Invite Link form
  const initialSectionScope = getInitialFormAcademicScope(sections, {
    requireExplicitSelection: false,
    defaultSectionId: defaultSectionFilter || undefined,
  });
  const [linkRoleId, setLinkRoleId] = useState(
    roles.find((r) => r.name === "Student")?.id ?? roles[0]?.id ?? ""
  );
  const [linkScopeType, setLinkScopeType] = useState<
    "ORG" | "SECTION" | "DEPARTMENT"
  >(sections.length > 0 ? "SECTION" : "ORG");
  const [linkSectionScope, setLinkSectionScope] =
    useState<AcademicScopeSelection>({
      departmentId:
        sections.find((s) => s.id === initialSectionScope.sectionId)
          ?.departmentId ?? "",
      ...initialSectionScope,
    });
  const [linkScopeId, setLinkScopeId] = useState(sections[0]?.id ?? "");
  const [linkLabel, setLinkLabel] = useState("");
  const [linkMaxUses, setLinkMaxUses] = useState("");
  const [linkExpiresAt, setLinkExpiresAt] = useState("");

  // Bulk Email form
  const [rawEmails, setRawEmails] = useState("");
  const [customMessage, setCustomMessage] = useState("");
  const [emailRoleId, setEmailRoleId] = useState(
    roles.find((r) => r.name === "Student")?.id ?? roles[0]?.id ?? ""
  );
  const [emailScopeType, setEmailScopeType] = useState<
    "ORG" | "DEPARTMENT" | "SECTION"
  >(sections.length > 0 ? "SECTION" : departments.length > 0 ? "DEPARTMENT" : "ORG");
  const [emailSectionScope, setEmailSectionScope] =
    useState<AcademicScopeSelection>({
      departmentId:
        sections.find((s) => s.id === initialSectionScope.sectionId)
          ?.departmentId ?? "",
      ...initialSectionScope,
    });
  const [emailScopeId, setEmailScopeId] = useState(
    sections[0]?.id ?? departments[0]?.id ?? ""
  );
  const [sendingBatch, setSendingBatch] = useState(false);
  const [emailActionId, setEmailActionId] = useState<string | null>(null);

  const [copiedKey, setCopiedKey] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [message, setMessage] = useState<string | null>(null);

  const canTargetOrgScope = viewerScopeType === "ORG";
  const rolesForInvites = useMemo(
    () =>
      roles.filter(
        (r) =>
          r.name !== "Owner" && (canTargetOrgScope || r.scopeType !== "ORG")
      ),
    [roles, canTargetOrgScope]
  );
  const emailPreview = useMemo(() => parseBulkEmails(rawEmails), [rawEmails]);
  const resolvedLinkScopeId =
    linkScopeType === "ORG"
      ? organizationId
      : linkScopeType === "SECTION"
        ? linkSectionScope.sectionId
        : linkScopeId;
  const resolvedEmailScopeId =
    emailScopeType === "ORG"
      ? organizationId
      : emailScopeType === "SECTION"
        ? emailSectionScope.sectionId
        : emailScopeId;

  const selectedLinkRole = roles.find((r) => r.id === linkRoleId);
  const linkRequiresSection = isSectionRestrictedStudentRole(
    selectedLinkRole?.name
  );
  const linkAllowsOrgScope =
    canTargetOrgScope && isOrgGovernanceRole(selectedLinkRole?.name);
  const selectedEmailRole = roles.find((r) => r.id === emailRoleId);
  const emailRequiresSection = isSectionRestrictedStudentRole(
    selectedEmailRole?.name
  );
  const emailAllowsOrgScope =
    canTargetOrgScope && isOrgGovernanceRole(selectedEmailRole?.name);

  const visibleMembers = useMemo(
    () =>
      isPlatformOwner
        ? members
        : members.filter(
            (m) =>
              !isPlatformOwnerOnlyRecord({
                roleName: m.roleName,
                email: m.email,
              })
          ),
    [members, isPlatformOwner]
  );

  const filteredMembers = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return visibleMembers.filter((m) => {
      const deptOnlyFilter =
        Boolean(memberScopeFilter.departmentId) &&
        !memberScopeFilter.batchId &&
        !memberScopeFilter.yearId &&
        !memberScopeFilter.sectionId;
      const matchesDeptMulti =
        deptOnlyFilter &&
        Boolean(
          m.departmentIds?.includes(memberScopeFilter.departmentId!)
        );
      if (
        !matchesDeptMulti &&
        !matchesAcademicScopeFilter(
          sections,
          {
            departmentId: m.departmentId ?? null,
            batchId: m.batchId ?? null,
            yearId: m.yearId ?? null,
            sectionId: m.sectionId ?? null,
          },
          memberScopeFilter
        )
      ) {
        return false;
      }
      if (!q) return true;
      return (
        m.name.toLowerCase().includes(q) ||
        (m.username ?? "").toLowerCase().includes(q) ||
        (m.rollNumber ?? "").toLowerCase().includes(q) ||
        m.email.toLowerCase().includes(q)
      );
    });
  }, [visibleMembers, searchQuery, memberScopeFilter, sections]);

  async function copyInviteUrl(link: InviteLinkItem) {
    const lower = link.roleName.toLowerCase();
    const path = lower.includes("faculty")
      ? `/join/faculty/${link.token}`
      : lower.includes("student")
        ? `/join/student/${link.token}`
        : `/join/${link.token}`;
    await navigator.clipboard.writeText(`${window.location.origin}${path}`);
    setCopiedKey(link.id);
    setTimeout(() => setCopiedKey(null), 2000);
  }

  function hydrateDepartmentRoles(
    raw: unknown
  ): MemberDepartmentRoleItem[] | undefined {
    if (!Array.isArray(raw)) return undefined;
    return raw.map((entry) => {
      const item = entry as {
        departmentId: string;
        roleId: string;
        roleName: string;
      };
      const dept = departments.find((d) => d.id === item.departmentId);
      return {
        departmentId: item.departmentId,
        departmentCode: dept?.code,
        regulationName: dept?.regulationName,
        roleId: item.roleId,
        roleName: item.roleName,
      };
    });
  }

  async function handleRoleChange(memberId: string, roleId: string) {
    setError(null);
    const res = await fetch(`/api/org/${organizationId}/members/${memberId}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ roleId }),
    });
    const json = await res.json();
    if (!res.ok) {
      setError(json.error || "Unable to update member role.");
      return;
    }
    const updatedMember = json.member as
      | {
          roleId?: string;
          scopeType?: string;
          scopeId?: string | null;
          sectionId?: string | null;
        }
      | undefined;
    const effectiveRoleId = updatedMember?.roleId ?? roleId;
    const roleName = roles.find((r) => r.id === effectiveRoleId)?.name ?? "";
    const updatedDeptIds = Array.isArray(json.departmentIds)
      ? (json.departmentIds as string[])
      : undefined;
    const updatedDeptRoles = hydrateDepartmentRoles(json.departmentRoles);
    const deptLabels = updatedDeptIds
      ?.map((id) => departments.find((d) => d.id === id)?.label ?? id)
      .filter(Boolean);

    setMembers((prev) =>
      prev.map((m) =>
        m.id === memberId
          ? {
              ...m,
              roleId: effectiveRoleId,
              roleName: roleName || m.roleName,
              ...(updatedMember?.scopeType
                ? { scopeType: updatedMember.scopeType }
                : {}),
              ...(updatedMember && "scopeId" in updatedMember
                ? { scopeId: updatedMember.scopeId ?? null }
                : {}),
              ...(updatedMember && "sectionId" in updatedMember
                ? {
                    sectionId: updatedMember.sectionId ?? null,
                    ...(updatedMember.sectionId === null
                      ? { sectionLabel: null, batchId: null, yearId: null }
                      : {}),
                  }
                : {}),
              ...(updatedDeptIds && updatedMember?.scopeType === "DEPARTMENT"
                ? {
                    departmentIds: updatedDeptIds,
                    departmentId: updatedDeptIds[0] ?? null,
                    departmentLabel: deptLabels?.join(", ") ?? m.departmentLabel,
                  }
                : updatedMember?.scopeType !== "DEPARTMENT"
                  ? {
                      departmentIds: [],
                      departmentRoles: [],
                    }
                  : {}),
              ...(updatedDeptRoles ? { departmentRoles: updatedDeptRoles } : {}),
            }
          : m
      )
    );
    router.refresh();
  }

  async function handleMemberScopeChange(memberId: string, nextValue: string) {
    setError(null);
    setMessage(null);
    const isDept = nextValue.startsWith("DEPT:");
    const nextScopeType = isDept ? "DEPARTMENT" : "ORG";
    const nextScopeId = isDept ? nextValue.slice(5) : organizationId;

    const currentMember = members.find((m) => m.id === memberId);
    const existingExtras = (currentMember?.departmentIds ?? []).filter(
      (id) => id !== currentMember?.scopeId && id !== nextScopeId
    );
    const nextDeptIds = isDept
      ? Array.from(new Set([nextScopeId, ...existingExtras]))
      : [];

    const res = await fetch(`/api/org/${organizationId}/members/${memberId}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        scopeType: nextScopeType,
        scopeId: nextScopeId,
        ...(isDept ? { extraDepartmentIds: nextDeptIds } : {}),
      }),
    });
    const json = await res.json();
    if (!res.ok) {
      setError(json.error || "Unable to update member department scope.");
      return;
    }

    const updatedMember = json.member as { roleId?: string } | undefined;
    const effectiveRoleId = updatedMember?.roleId ?? currentMember?.roleId;
    const effectiveRoleName =
      roles.find((r) => r.id === effectiveRoleId)?.name ??
      currentMember?.roleName;
    const updatedDeptRoles = hydrateDepartmentRoles(json.departmentRoles);
    const labels = nextDeptIds
      .map((id) => departments.find((d) => d.id === id)?.label ?? id)
      .filter(Boolean);
    setMembers((prev) =>
      prev.map((m) =>
        m.id === memberId
          ? {
              ...m,
              ...(effectiveRoleId ? { roleId: effectiveRoleId } : {}),
              ...(effectiveRoleName ? { roleName: effectiveRoleName } : {}),
              scopeType: nextScopeType,
              scopeId: nextScopeId,
              departmentId: isDept ? nextScopeId : null,
              departmentIds: nextDeptIds,
              departmentRoles: isDept ? (updatedDeptRoles ?? m.departmentRoles) : [],
              batchId: null,
              yearId: null,
              sectionId: null,
              sectionLabel: null,
              departmentLabel: isDept ? labels.join(", ") : null,
            }
          : m
      )
    );
    setMessage(
      isDept
        ? `Updated faculty scope to ${labels.join(", ")}.`
        : "Updated member scope to Whole Organization."
    );
    router.refresh();
  }

  async function handleUpdateMemberDepartments(
    memberId: string,
    nextDeptIds: string[]
  ) {
    const uniqueDeptIds = Array.from(new Set(nextDeptIds.filter(Boolean)));
    if (uniqueDeptIds.length === 0) return;

    setError(null);
    setMessage(null);
    const currentMember = members.find((m) => m.id === memberId);
    const primaryDeptId =
      currentMember?.scopeId && uniqueDeptIds.includes(currentMember.scopeId)
        ? currentMember.scopeId
        : uniqueDeptIds[0];

    const res = await fetch(`/api/org/${organizationId}/members/${memberId}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        scopeType: "DEPARTMENT",
        scopeId: primaryDeptId,
        extraDepartmentIds: uniqueDeptIds,
      }),
    });
    const json = await res.json();
    if (!res.ok) {
      setError(json.error || "Unable to update assigned departments.");
      return;
    }

    const updatedMember = json.member as { roleId?: string } | undefined;
    const effectiveRoleId = updatedMember?.roleId ?? currentMember?.roleId;
    const effectiveRoleName =
      roles.find((r) => r.id === effectiveRoleId)?.name ??
      currentMember?.roleName;
    const updatedDeptRoles = hydrateDepartmentRoles(json.departmentRoles);
    const labels = uniqueDeptIds
      .map((id) => departments.find((d) => d.id === id)?.label ?? id)
      .filter(Boolean);
    setMembers((prev) =>
      prev.map((m) =>
        m.id === memberId
          ? {
              ...m,
              ...(effectiveRoleId ? { roleId: effectiveRoleId } : {}),
              ...(effectiveRoleName ? { roleName: effectiveRoleName } : {}),
              scopeType: "DEPARTMENT",
              scopeId: primaryDeptId,
              departmentId: primaryDeptId,
              departmentIds: uniqueDeptIds,
              ...(updatedDeptRoles ? { departmentRoles: updatedDeptRoles } : {}),
              batchId: null,
              yearId: null,
              sectionId: null,
              sectionLabel: null,
              departmentLabel: labels.join(", "),
            }
          : m
      )
    );
    setMessage(`Updated assigned departments: ${labels.join(", ")}.`);
    router.refresh();
  }

  async function handleUpdateMemberDepartmentRole(
    memberId: string,
    departmentId: string,
    roleId: string
  ) {
    const currentMember = members.find((m) => m.id === memberId);
    if (!currentMember || !roleId) return;

    const assignedDeptIds =
      currentMember.departmentIds && currentMember.departmentIds.length > 0
        ? currentMember.departmentIds
        : currentMember.scopeType === "DEPARTMENT" && currentMember.scopeId
          ? [currentMember.scopeId]
          : [departmentId];
    const uniqueDeptIds = Array.from(
      new Set([...assignedDeptIds, departmentId])
    );

    const existingMap = new Map(
      (currentMember.departmentRoles ?? []).map((dr) => [
        dr.departmentId,
        dr.roleId,
      ])
    );
    const departmentRolesPayload = uniqueDeptIds.map((deptId) => ({
      departmentId: deptId,
      roleId:
        deptId === departmentId
          ? roleId
          : (existingMap.get(deptId) ?? currentMember.roleId),
    }));

    setError(null);
    setMessage(null);
    const res = await fetch(`/api/org/${organizationId}/members/${memberId}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ departmentRoles: departmentRolesPayload }),
    });
    const json = await res.json();
    if (!res.ok) {
      setError(json.error || "Unable to update department role.");
      return;
    }

    const updatedMember = json.member as { roleId?: string } | undefined;
    const effectiveRoleId = updatedMember?.roleId ?? currentMember.roleId;
    const effectiveRoleName =
      roles.find((r) => r.id === effectiveRoleId)?.name ??
      currentMember.roleName;
    const updatedDeptRoles = hydrateDepartmentRoles(json.departmentRoles);
    const deptCode =
      departments.find((d) => d.id === departmentId)?.code ?? departmentId;
    const pickedRoleName = roles.find((r) => r.id === roleId)?.name ?? "role";

    setMembers((prev) =>
      prev.map((m) =>
        m.id === memberId
          ? {
              ...m,
              roleId: effectiveRoleId,
              roleName: effectiveRoleName,
              ...(updatedDeptRoles ? { departmentRoles: updatedDeptRoles } : {}),
            }
          : m
      )
    );
    setMessage(`Updated ${currentMember.name}'s role in ${deptCode} to ${pickedRoleName}.`);
    router.refresh();
  }

  async function handleStudentSectionChange(
    memberId: string,
    nextSectionId: string
  ) {
    if (!nextSectionId) return;
    setError(null);
    setMessage(null);
    const res = await fetch(`/api/org/${organizationId}/members/${memberId}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        scopeType: "SECTION",
        scopeId: nextSectionId,
        sectionId: nextSectionId,
        extraSectionIds: [nextSectionId],
      }),
    });
    const json = await res.json();
    if (!res.ok) {
      setError(json.error || "Unable to reassign student section.");
      return;
    }
    const sec = sections.find((s) => s.id === nextSectionId);
    setMembers((prev) =>
      prev.map((m) =>
        m.id === memberId
          ? {
              ...m,
              scopeType: "SECTION",
              scopeId: nextSectionId,
              sectionId: nextSectionId,
              batchId: sec?.batchId ?? null,
              yearId: sec?.yearId ?? null,
              departmentId: sec?.departmentId ?? null,
              sectionLabel: sec?.label ?? null,
            }
          : m
      )
    );
    setMessage(
      sec
        ? `Moved student to ${sec.label}.`
        : "Updated student section assignment."
    );
    router.refresh();
  }

  async function handleCreateLink(e: React.FormEvent) {
    e.preventDefault();
    if (linkRequiresSection && (linkScopeType !== "SECTION" || !resolvedLinkScopeId)) {
      setError(
        sections.length === 0
          ? "Create at least one Section under Structure before creating Student or CR invite links."
          : "Select Department, Batch, Year, and Section for Student / CR invite links."
      );
      return;
    }
    if (linkScopeType === "SECTION" && !resolvedLinkScopeId) {
      setError("Select a Target Section for this invite link.");
      return;
    }
    if (linkScopeType === "DEPARTMENT" && !resolvedLinkScopeId) {
      setError("Select a Target Department for this invite link.");
      return;
    }
    setError(null);
    setMessage(null);

    const res = await fetch(`/api/org/${organizationId}/invites/links`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        roleId: linkRoleId,
        scopeType: linkScopeType,
        scopeId: resolvedLinkScopeId,
        label: linkLabel,
        maxUses: linkMaxUses ? Number(linkMaxUses) : null,
        expiresAt: linkExpiresAt ? new Date(linkExpiresAt).toISOString() : null,
      }),
    });
    const json = await res.json();
    if (!res.ok) {
      setError(json.error || "Unable to create invite link.");
      return;
    }
    setLinks((prev) => [
      {
        id: json.inviteLink.id,
        token: json.inviteLink.token,
        label: json.inviteLink.label,
        roleName: json.inviteLink.role.name,
        scopeType: json.inviteLink.scopeType,
        expiresAt: json.inviteLink.expiresAt,
        maxUses: json.inviteLink.maxUses,
        usedCount: 0,
        active: true,
      },
      ...prev,
    ]);
    setLinkLabel("");
    setMessage("Invite link generated.");
  }

  async function handleToggleLink(
    linkId: string,
    payload: { active?: boolean; regenerate?: boolean }
  ) {
    const res = await fetch(
      `/api/org/${organizationId}/invites/links/${linkId}`,
      {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      }
    );
    const json = await res.json();
    if (res.ok) {
      setLinks((prev) =>
        prev.map((l) =>
          l.id === linkId
            ? {
                ...l,
                token: json.inviteLink.token,
                active: json.inviteLink.active,
              }
            : l
        )
      );
    }
  }

  async function handleCsvUpload(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    const text = await file.text();
    setRawEmails((prev) => (prev ? `${prev}\n${text}` : text));
  }

  async function handleSendBatch(e: React.FormEvent) {
    e.preventDefault();
    if (emailScopeType === "SECTION" && !resolvedEmailScopeId) {
      setError(
        emailRequiresSection
          ? "Select Department, Batch, Year, and Section before sending Student / CR invites."
          : "Select a Target Section or change Scope to Department / Whole Organization."
      );
      return;
    }
    if (emailScopeType === "DEPARTMENT" && !resolvedEmailScopeId) {
      setError("Select a Department before sending department invites.");
      return;
    }
    setError(null);
    setMessage(null);
    setSendingBatch(true);
    try {
      const res = await fetch(`/api/org/${organizationId}/invites/emails`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          rawEmails,
          ...(customMessage.trim() ? { customMessage: customMessage.trim() } : {}),
          roleId: emailRoleId,
          scopeType: emailScopeType,
          scopeId: resolvedEmailScopeId,
        }),
      });
      const json = await res.json();
      if (!res.ok) {
        setError(json.error || "Failed to send email invites.");
        return;
      }
      const added: EmailInviteItem[] = (json.created ?? []).map(
        (c: {
          id: string;
          email: string;
          role: { name: string };
          status: string;
          expiresAt: string;
          errorMessage: string | null;
        }) => ({
          id: c.id,
          email: c.email,
          roleName: c.role.name,
          effectiveStatus: c.status,
          expiresAt: c.expiresAt,
          errorMessage: c.errorMessage,
        })
      );
      const replacedEmails = new Set(added.map((a) => a.email.toLowerCase()));
      setEmailInvites((prev) => [
        ...added,
        ...prev.filter(
          (inv) =>
            !(
              replacedEmails.has(inv.email.toLowerCase()) &&
              (inv.effectiveStatus === "PENDING" ||
                inv.effectiveStatus === "FAILED")
            )
        ),
      ]);
      setRawEmails("");
      setCustomMessage("");

      const delivery = json.summary?.emailDelivery;
      const failedCount = delivery?.failedCount ?? json.summary?.failedCount ?? 0;
      const sentCount =
        delivery?.provider === "dev-preview"
          ? (delivery?.previewCount ?? added.length)
          : (delivery?.sentCount ?? json.summary?.sentCount ?? 0);

      const skippedDomain: string[] = Array.isArray(json.summary?.skippedDomain)
        ? json.summary.skippedDomain
        : [];
      const allowedDomains: string[] = Array.isArray(
        json.summary?.allowedEmailDomains
      )
        ? json.summary.allowedEmailDomains
        : [];

      const domainWarning =
        skippedDomain.length > 0
          ? `Blocked by Allowed Email Domains${
              allowedDomains.length > 0
                ? ` (${allowedDomains.join(", ")})`
                : ""
            }: ${skippedDomain.join(", ")}.`
          : null;

      if (failedCount > 0 || domainWarning) {
        const parts = [];
        if (domainWarning) parts.push(domainWarning);
        if (failedCount > 0) {
          parts.push(
            `Failed to deliver ${failedCount} invite email(s)${
              delivery?.firstError ? `: ${delivery.firstError}` : "."
            }`
          );
        }
        setError(parts.join(" "));
      }

      if (sentCount > 0) {
        const providerNote =
          delivery?.provider === "dev-preview"
            ? " (preview mode — configure SMTP/Resend env vars to send live emails)"
            : delivery?.provider
              ? ` via ${String(delivery.provider).toUpperCase()}`
              : "";
        setMessage(
          `Invite email sent to ${sentCount} recipient${sentCount === 1 ? "" : "s"}${providerNote}.`
        );
      }
      router.refresh();
    } finally {
      setSendingBatch(false);
    }
  }

  async function handleEmailAction(
    inviteId: string,
    action: "RESEND" | "CANCEL"
  ) {
    setError(null);
    setMessage(null);
    setEmailActionId(inviteId);
    try {
      const res = await fetch(
        `/api/org/${organizationId}/invites/emails/${inviteId}`,
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ action }),
        }
      );
      const json = await res.json();
      if (!res.ok) {
        setError(json.error || "Unable to update invite.");
        return;
      }
      setEmailInvites((prev) =>
        prev.map((inv) =>
          inv.id === inviteId
            ? {
                ...inv,
                effectiveStatus: json.emailInvite.status,
                expiresAt: json.emailInvite.expiresAt,
                errorMessage: json.emailInvite.errorMessage ?? null,
              }
            : inv
        )
      );
      if (action === "RESEND") {
        if (json.emailDelivery && !json.emailDelivery.ok) {
          setError(
            `Resend failed: ${json.emailDelivery.error || "SMTP delivery error."}`
          );
        } else {
          setMessage(`Invite re-sent to ${json.emailInvite.email}.`);
        }
      }
    } finally {
      setEmailActionId(null);
    }
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold tracking-tight">
            Members & Invitations
          </h1>
          <p className="text-sm text-slate-600 dark:text-slate-400">
            Manage members by section, generate role-bound invite links, and
            send bulk email invites.
          </p>
        </div>

        <div className="flex rounded-xl border border-slate-200 bg-white p-1 dark:border-slate-800 dark:bg-slate-900">
          <button
            type="button"
            onClick={() => setTab("members")}
            className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-semibold ${
              tab === "members"
                ? "bg-indigo-600 text-white"
                : "text-slate-600 dark:text-slate-300"
            }`}
          >
            <Users className="h-3.5 w-3.5" /> Members ({visibleMembers.length})
          </button>
          {canInvite && (
            <>
              <button
                type="button"
                onClick={() => setTab("faculty")}
                className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-semibold ${
                  tab === "faculty"
                    ? "bg-indigo-600 text-white"
                    : "text-slate-600 dark:text-slate-300"
                }`}
              >
                <MailPlus className="h-3.5 w-3.5" /> Add Faculty
              </button>
              <button
                type="button"
                onClick={() => setTab("students")}
                className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-semibold ${
                  tab === "students"
                    ? "bg-indigo-600 text-white"
                    : "text-slate-600 dark:text-slate-300"
                }`}
              >
                <MailPlus className="h-3.5 w-3.5" /> Add Students
              </button>
              <button
                type="button"
                onClick={() => setTab("links")}
                className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-semibold ${
                  tab === "links"
                    ? "bg-indigo-600 text-white"
                    : "text-slate-600 dark:text-slate-300"
                }`}
              >
                <Link2 className="h-3.5 w-3.5" /> Invite Links ({links.length})
              </button>
              <button
                type="button"
                onClick={() => setTab("emails")}
                className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-semibold ${
                  tab === "emails"
                    ? "bg-indigo-600 text-white"
                    : "text-slate-600 dark:text-slate-300"
                }`}
              >
                <Mail className="h-3.5 w-3.5" /> Bulk Emails (
                {emailInvites.length})
              </button>
            </>
          )}
        </div>
      </div>

      {error && (
        <p className="rounded-xl border border-red-200 bg-red-50 px-4 py-2.5 text-sm text-red-700 dark:border-red-900/50 dark:bg-red-950/40 dark:text-red-300">
          {error}
        </p>
      )}
      {message && (
        <p className="rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-2.5 text-sm text-emerald-700 dark:border-emerald-900/50 dark:bg-emerald-950/40 dark:text-emerald-300">
          {message}
        </p>
      )}

      {tab === "members" && (
        <div className="space-y-4">
          <div className="flex flex-wrap gap-3">
            <div className="relative flex-1 min-w-[220px]">
              <Search className="absolute left-3 top-2.5 h-4 w-4 text-slate-400" />
              <input
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Search by name, @username, roll number, or email..."
                className="w-full rounded-xl border border-slate-300 bg-white pl-9 pr-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-900"
              />
            </div>
            <AcademicScopeSelectors
              mode="filter"
              includeDepartment
              sections={sections}
              value={memberScopeFilter}
              onChange={setMemberScopeFilter}
            />
          </div>

          <div className="overflow-x-auto rounded-2xl border border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900">
            <table className="w-full text-left text-sm">
              <thead>
                <tr className="border-b border-slate-200 text-xs text-slate-500 dark:border-slate-800">
                  <th className="px-4 py-3 font-semibold">Member</th>
                  <th className="px-4 py-3 font-semibold">Roll / ID</th>
                  <th className="px-4 py-3 font-semibold">Department / Section</th>
                  <th className="px-4 py-3 font-semibold">Role</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {filteredMembers.map((m) => {
                  const isLockedOwner =
                    m.roleName === "Owner" || isPlatformOwnerEmail(m.email);
                  return (
                  <tr key={m.id}>
                    <td className="px-4 py-3">
                      <Link
                        href={m.username ? `/u/${m.username}` : "#"}
                        className="font-semibold hover:text-indigo-600"
                      >
                        {m.name}
                      </Link>
                      <p className="text-xs text-slate-500">
                        @{m.username ?? "pending"} · {m.email}
                      </p>
                    </td>
                    <td className="px-4 py-3 font-mono text-xs">
                      {m.rollNumber || m.employeeId || "—"}
                    </td>
                    <td className="px-4 py-3 text-xs text-slate-600 dark:text-slate-400">
                      {isLockedOwner ? (
                        <span className="font-medium text-amber-600 dark:text-amber-300">
                          Whole Organization (Locked)
                        </span>
                      ) : isSectionRestrictedStudentRole(m.roleName) ? (
                        canManageMembers && sections.length > 0 ? (
                          <StudioSelect
                            aria-label={`Assign section for ${m.name}`}
                            value={m.sectionId ?? ""}
                            onChange={(e) =>
                              void handleStudentSectionChange(
                                m.id,
                                e.target.value
                              )
                            }
                            className="text-xs"
                          >
                            {!m.sectionId && (
                              <option value="">No section assigned</option>
                            )}
                            {sections.map((s) => (
                              <option key={s.id} value={s.id}>
                                {s.label}
                              </option>
                            ))}
                          </StudioSelect>
                        ) : (
                          m.sectionLabel || "No section assigned"
                        )
                      ) : canManageMembers && departments.length > 0 ? (() => {
                        const assignedDeptIds =
                          m.departmentIds && m.departmentIds.length > 0
                            ? m.departmentIds
                            : m.scopeType === "DEPARTMENT" && m.scopeId
                              ? [m.scopeId]
                              : [];
                        const unassignedDepts = departments.filter(
                          (d) => !assignedDeptIds.includes(d.id)
                        );
                        const allowOrgOption =
                          canTargetOrgScope && isOrgGovernanceRole(m.roleName);

                        return (
                          <div className="space-y-1.5">
                            <div className="flex flex-wrap items-center gap-1.5">
                              <StudioSelect
                                aria-label={`Assign scope for ${m.name}`}
                                value={
                                  m.scopeType === "DEPARTMENT" && m.scopeId
                                    ? `DEPT:${m.scopeId}`
                                    : m.scopeType === "ORG" && allowOrgOption
                                      ? "ORG"
                                      : ""
                                }
                                onChange={(e) => {
                                  if (e.target.value) {
                                    void handleMemberScopeChange(
                                      m.id,
                                      e.target.value
                                    );
                                  }
                                }}
                                className="text-xs"
                              >
                                {m.scopeType === "ORG" && !allowOrgOption && (
                                  <option value="">Select department...</option>
                                )}
                                {m.scopeType !== "DEPARTMENT" &&
                                  m.scopeType !== "ORG" && (
                                    <option value="">
                                      {m.sectionLabel
                                        ? `Section: ${m.sectionLabel}`
                                        : `${m.scopeType} scope`}
                                    </option>
                                  )}
                                {allowOrgOption && (
                                  <option value="ORG">Whole Organization</option>
                                )}
                                {departments.map((d) => (
                                  <option key={d.id} value={`DEPT:${d.id}`}>
                                    Dept: {d.code} ({d.regulationName})
                                  </option>
                                ))}
                              </StudioSelect>

                              {unassignedDepts.length > 0 && (
                                <StudioSelect
                                  aria-label={`Add another department for ${m.name}`}
                                  value=""
                                  onChange={(e) => {
                                    const nextId = e.target.value;
                                    if (!nextId) return;
                                    void handleUpdateMemberDepartments(m.id, [
                                      ...assignedDeptIds,
                                      nextId,
                                    ]);
                                  }}
                                  className="text-xs"
                                >
                                  <option value="">+ Add dept</option>
                                  {unassignedDepts.map((d) => (
                                    <option key={d.id} value={d.id}>
                                      + {d.code} ({d.regulationName})
                                    </option>
                                  ))}
                                </StudioSelect>
                              )}
                            </div>

                            {assignedDeptIds.length > 1 && (
                              <div className="flex flex-wrap gap-1.5">
                                {assignedDeptIds.map((deptId) => {
                                  const dept = departments.find(
                                    (d) => d.id === deptId
                                  );
                                  const deptRole = m.departmentRoles?.find(
                                    (dr) => dr.departmentId === deptId
                                  );
                                  const activeDeptRoleId =
                                    deptRole?.roleId ?? m.roleId;
                                  const deptAssignableRoles = roles.filter(
                                    (r) =>
                                      r.name !== "Owner" &&
                                      r.scopeType !== "ORG" &&
                                      !isOrgGovernanceRole(r.name) &&
                                      !isSectionRestrictedStudentRole(r.name)
                                  );
                                  return (
                                    <span
                                      key={deptId}
                                      className="inline-flex items-center gap-1 rounded-md border border-indigo-200 bg-indigo-50 px-2 py-0.5 text-[11px] font-medium text-indigo-700 dark:border-indigo-800 dark:bg-indigo-950/60 dark:text-indigo-300"
                                    >
                                      <span>
                                        {dept
                                          ? `${dept.code} (${dept.regulationName})`
                                          : deptId}
                                      </span>
                                      {!isOrgGovernanceRole(m.roleName) &&
                                      deptAssignableRoles.length > 0 ? (
                                        <StudioSelect
                                          aria-label={`Role for ${m.name} in ${dept?.code ?? deptId}`}
                                          value={activeDeptRoleId}
                                          onChange={(e) =>
                                            void handleUpdateMemberDepartmentRole(
                                              m.id,
                                              deptId,
                                              e.target.value
                                            )
                                          }
                                          className="h-5 rounded border-indigo-300/70 bg-white/80 px-1 py-0 text-[10px] font-semibold text-indigo-800 dark:border-indigo-700 dark:bg-indigo-900/70 dark:text-indigo-100"
                                        >
                                          {deptAssignableRoles.map((r) => (
                                            <option key={r.id} value={r.id}>
                                              {r.name}
                                            </option>
                                          ))}
                                        </StudioSelect>
                                      ) : (
                                        <span className="rounded bg-white/70 px-1 text-[10px] dark:bg-indigo-900/70">
                                          {deptRole?.roleName ?? m.roleName}
                                        </span>
                                      )}
                                      <button
                                        type="button"
                                        onClick={() =>
                                          void handleUpdateMemberDepartments(
                                            m.id,
                                            assignedDeptIds.filter(
                                              (id) => id !== deptId
                                            )
                                          )
                                        }
                                        aria-label={`Remove ${dept?.code ?? deptId} from ${m.name}`}
                                        className="rounded hover:text-rose-500"
                                      >
                                        <X className="h-3 w-3" />
                                      </button>
                                    </span>
                                  );
                                })}
                              </div>
                            )}
                          </div>
                        );
                      })() : m.sectionLabel ? (
                        m.sectionLabel
                      ) : m.scopeType === "DEPARTMENT" &&
                        m.departmentRoles &&
                        m.departmentRoles.length > 1 ? (
                        <div className="flex flex-wrap gap-1">
                          {m.departmentRoles.map((dr) => (
                            <span
                              key={dr.departmentId}
                              className="inline-flex items-center gap-1 rounded-md border border-line bg-bg-subtle px-2 py-0.5 text-[11px]"
                            >
                              {dr.departmentCode ?? dr.departmentId}
                              {dr.regulationName
                                ? ` (${dr.regulationName})`
                                : ""}
                              : <strong>{dr.roleName}</strong>
                            </span>
                          ))}
                        </div>
                      ) : m.scopeType === "DEPARTMENT" && m.departmentLabel ? (
                        `Dept: ${m.departmentLabel}`
                      ) : (
                        "Whole Organization"
                      )}
                    </td>
                    <td className="px-4 py-3">
                      {canManageMembers && !isLockedOwner ? (
                        <div className="space-y-1">
                          <StudioSelect
                            value={m.roleId}
                            onChange={(e) =>
                              void handleRoleChange(m.id, e.target.value)
                            }
                            className="text-xs"
                          >
                            {roles
                              .filter(
                                (r) =>
                                  r.name !== "Owner" &&
                                  (canTargetOrgScope ||
                                    r.scopeType !== "ORG" ||
                                    r.id === m.roleId)
                              )
                              .map((r) => (
                                <option key={r.id} value={r.id}>
                                  {r.name}
                                </option>
                              ))}
                          </StudioSelect>
                          {m.departmentRoles &&
                            m.departmentRoles.length > 1 &&
                            new Set(m.departmentRoles.map((dr) => dr.roleId))
                              .size > 1 && (
                              <p className="text-[10px] text-ink-muted">
                                {m.departmentRoles
                                  .map(
                                    (dr) =>
                                      `${dr.departmentCode ?? dr.departmentId}: ${dr.roleName}`
                                  )
                                  .join(" · ")}
                              </p>
                            )}
                        </div>
                      ) : (
                        <div className="space-y-1">
                          <span
                            className={`rounded-full px-2.5 py-0.5 text-xs font-medium ${
                              isLockedOwner
                                ? "bg-amber-500/15 text-amber-600 dark:text-amber-300"
                                : "bg-indigo-50 text-indigo-700 dark:bg-indigo-950 dark:text-indigo-300"
                            }`}
                          >
                            {isLockedOwner ? "Owner (Locked)" : m.roleName}
                          </span>
                          {m.departmentRoles &&
                            m.departmentRoles.length > 1 &&
                            new Set(m.departmentRoles.map((dr) => dr.roleId))
                              .size > 1 && (
                              <p className="text-[10px] text-ink-muted">
                                {m.departmentRoles
                                  .map(
                                    (dr) =>
                                      `${dr.departmentCode ?? dr.departmentId}: ${dr.roleName}`
                                  )
                                  .join(" · ")}
                              </p>
                            )}
                        </div>
                      )}
                    </td>
                  </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {tab === "faculty" && canInvite && (
        <AddFacultyPanel
          organizationId={organizationId}
          departments={departments}
          onChanged={() => router.refresh()}
        />
      )}

      {tab === "students" && canInvite && (
        <AddStudentsPanel
          organizationId={organizationId}
          sections={sections}
          defaultSectionId={defaultSectionFilter || undefined}
        />
      )}

      {tab === "links" && canInvite && (
        <div className="space-y-6">
          <form
            onSubmit={handleCreateLink}
            className="grid gap-3 rounded-2xl border border-slate-200 bg-white p-5 sm:grid-cols-2 lg:grid-cols-5 dark:border-slate-800 dark:bg-slate-900"
          >
            <div>
              <label className="block text-xs font-medium">Role</label>
              <StudioSelect
                value={linkRoleId}
                onChange={(e) => {
                  const nextId = e.target.value;
                  setLinkRoleId(nextId);
                  const nextRole = roles.find((r) => r.id === nextId);
                  if (isSectionRestrictedStudentRole(nextRole?.name)) {
                    setLinkScopeType("SECTION");
                    setLinkScopeId(sections[0]?.id ?? "");
                  } else if (
                    (nextRole?.name === "Faculty" ||
                      nextRole?.name === "HOD" ||
                      nextRole?.name === "Coordinator") &&
                    departments.length > 0
                  ) {
                    setLinkScopeType("DEPARTMENT");
                    setLinkScopeId(departments[0].id);
                  } else if (
                    nextRole?.name === "Class Teacher" &&
                    sections.length > 0
                  ) {
                    setLinkScopeType("SECTION");
                    setLinkScopeId(sections[0].id);
                  }
                }}
                className="mt-1 w-full text-xs"
              >
                {rolesForInvites.map((r) => (
                  <option key={r.id} value={r.id}>
                    {r.name}
                  </option>
                ))}
              </StudioSelect>
            </div>
            <div>
              <label className="block text-xs font-medium">Scope Type</label>
              <StudioSelect
                value={linkScopeType}
                onChange={(e) => {
                  const nextScope = e.target.value as
                    | "ORG"
                    | "SECTION"
                    | "DEPARTMENT";
                  setLinkScopeType(nextScope);
                  if (nextScope === "SECTION") {
                    setLinkScopeId(sections[0]?.id ?? "");
                  } else if (nextScope === "DEPARTMENT") {
                    setLinkScopeId(departments[0]?.id ?? "");
                  }
                }}
                className="mt-1 w-full text-xs"
              >
                <option value="SECTION" disabled={sections.length === 0}>
                  Section{sections.length === 0 ? " (none yet)" : ""}
                </option>
                <option
                  value="DEPARTMENT"
                  disabled={linkRequiresSection || departments.length === 0}
                >
                  Department
                  {linkRequiresSection
                    ? " (not for students)"
                    : departments.length === 0
                      ? " (none yet)"
                      : ""}
                </option>
                <option
                  value="ORG"
                  disabled={!linkAllowsOrgScope}
                >
                  Whole Organization
                  {!linkAllowsOrgScope ? " (Admin/Director/Dean only)" : ""}
                </option>
              </StudioSelect>
            </div>
            {linkScopeType === "DEPARTMENT" && (
              <div className="sm:col-span-2">
                <label className="block text-xs font-medium">
                  Target Department
                </label>
                <StudioSelect
                  value={linkScopeId}
                  onChange={(e) => setLinkScopeId(e.target.value)}
                  disabled={departments.length === 0}
                  className="mt-1 w-full text-xs"
                >
                  {departments.length === 0 ? (
                    <option value="">No departments created yet</option>
                  ) : (
                    departments.map((d) => (
                      <option key={d.id} value={d.id}>
                        {d.label}
                      </option>
                    ))
                  )}
                </StudioSelect>
              </div>
            )}
            {linkScopeType === "SECTION" && (
              <div className="sm:col-span-2 lg:col-span-5">
                <AcademicScopeSelectors
                  mode="form"
                  includeDepartment
                  sections={sections}
                  value={linkSectionScope}
                  onChange={(next) => {
                    setLinkSectionScope(next);
                    setLinkScopeId(next.sectionId);
                  }}
                />
              </div>
            )}
            <div>
              <label className="block text-xs font-medium">
                Max Uses (Optional)
              </label>
              <input
                type="number"
                min={1}
                value={linkMaxUses}
                onChange={(e) => setLinkMaxUses(e.target.value)}
                placeholder="Unlimited"
                className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-2.5 py-2 text-xs dark:border-slate-700 dark:bg-slate-950"
              />
            </div>
            <div>
              <label className="block text-xs font-medium">
                Expiry (Optional)
              </label>
              <input
                type="datetime-local"
                value={linkExpiresAt}
                onChange={(e) => setLinkExpiresAt(e.target.value)}
                className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-2.5 py-2 text-xs dark:border-slate-700 dark:bg-slate-950"
              />
            </div>
            <div className="sm:col-span-2">
              <label className="block text-xs font-medium">
                Label (Optional)
              </label>
              <input
                value={linkLabel}
                onChange={(e) => setLinkLabel(e.target.value)}
                placeholder="e.g. CSE 2nd Year Sec A Student Join Link"
                className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-2.5 py-2 text-xs dark:border-slate-700 dark:bg-slate-950"
              />
            </div>
            <div className="flex items-end">
              <button
                type="submit"
                className="w-full rounded-xl bg-indigo-600 py-2 text-xs font-semibold text-white hover:bg-indigo-500"
              >
                Generate Invite Link
              </button>
            </div>
          </form>

          <div className="space-y-2">
            {links.map((l) => (
              <div
                key={l.id}
                className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-slate-200 bg-white p-4 text-sm dark:border-slate-800 dark:bg-slate-900"
              >
                <div>
                  <p className="font-semibold">
                    {l.label || `${l.roleName} Invite`}
                  </p>
                  <p className="font-mono text-xs text-slate-500">
                    {l.roleName} · {l.scopeType} · {l.usedCount}
                    {l.maxUses ? `/${l.maxUses}` : ""} uses ·{" "}
                    {l.active ? "Active" : "Disabled"}
                  </p>
                </div>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => void copyInviteUrl(l)}
                    className="inline-flex items-center gap-1 rounded-lg border border-slate-200 px-3 py-1.5 text-xs font-medium hover:bg-slate-100 dark:border-slate-700 dark:hover:bg-slate-800"
                  >
                    {copiedKey === l.id ? (
                      <Check className="h-3.5 w-3.5 text-emerald-600" />
                    ) : (
                      <Copy className="h-3.5 w-3.5" />
                    )}
                    Copy Link
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      void handleToggleLink(l.id, { regenerate: true })
                    }
                    className="rounded-lg border border-slate-200 p-1.5 hover:bg-slate-100 dark:border-slate-700"
                    title="Regenerate token"
                  >
                    <RefreshCw className="h-3.5 w-3.5" />
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      void handleToggleLink(l.id, { active: !l.active })
                    }
                    className="rounded-lg border border-slate-200 px-2.5 py-1 text-xs font-medium hover:bg-slate-100 dark:border-slate-700"
                  >
                    {l.active ? "Disable" : "Enable"}
                  </button>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {tab === "emails" && canInvite && (
        <div className="space-y-6">
          <form
            onSubmit={handleSendBatch}
            className="space-y-4 rounded-2xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900"
          >
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h2 className="text-base font-semibold">Bulk Email Invites</h2>
              <label className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg border border-slate-200 px-3 py-1.5 text-xs font-medium hover:bg-slate-50 dark:border-slate-700">
                <Upload className="h-3.5 w-3.5" />
                Upload CSV
                <input
                  type="file"
                  accept=".csv,.txt"
                  onChange={(e) => void handleCsvUpload(e)}
                  className="hidden"
                />
              </label>
            </div>

            <div className="grid gap-3 sm:grid-cols-3">
              <div>
                <label className="block text-xs font-medium">Role</label>
                <StudioSelect
                  value={emailRoleId}
                  onChange={(e) => {
                    const nextId = e.target.value;
                    setEmailRoleId(nextId);
                    const nextRole = roles.find((r) => r.id === nextId);
                    if (isSectionRestrictedStudentRole(nextRole?.name)) {
                      setEmailScopeType("SECTION");
                      setEmailScopeId(sections[0]?.id ?? "");
                    } else if (
                      (nextRole?.name === "Faculty" ||
                        nextRole?.name === "HOD" ||
                        nextRole?.name === "Coordinator") &&
                      departments.length > 0
                    ) {
                      setEmailScopeType("DEPARTMENT");
                      setEmailScopeId(departments[0].id);
                    } else if (
                      nextRole?.name === "Class Teacher" &&
                      sections.length > 0
                    ) {
                      setEmailScopeType("SECTION");
                      setEmailScopeId(sections[0].id);
                    }
                  }}
                  className="mt-1 w-full text-xs"
                >
                  {rolesForInvites.map((r) => (
                    <option key={r.id} value={r.id}>
                      {r.name}
                    </option>
                  ))}
                </StudioSelect>
              </div>
              <div>
                <label className="block text-xs font-medium">Scope</label>
                <StudioSelect
                  value={emailScopeType}
                  onChange={(e) => {
                    const nextScope = e.target.value as
                      | "ORG"
                      | "DEPARTMENT"
                      | "SECTION";
                    setEmailScopeType(nextScope);
                    if (nextScope === "SECTION") {
                      setEmailScopeId(sections[0]?.id ?? "");
                    } else if (nextScope === "DEPARTMENT") {
                      setEmailScopeId(departments[0]?.id ?? "");
                    }
                  }}
                  className="mt-1 w-full text-xs"
                >
                  <option value="SECTION" disabled={sections.length === 0}>
                    Section{sections.length === 0 ? " (none yet)" : ""}
                  </option>
                  <option
                    value="DEPARTMENT"
                    disabled={emailRequiresSection || departments.length === 0}
                  >
                    Department
                    {emailRequiresSection
                      ? " (not for students)"
                      : departments.length === 0
                        ? " (none yet)"
                        : ""}
                  </option>
                  <option
                    value="ORG"
                    disabled={!emailAllowsOrgScope}
                  >
                    Whole Organization
                    {!emailAllowsOrgScope ? " (Admin/Director/Dean only)" : ""}
                  </option>
                </StudioSelect>
              </div>
              {emailScopeType === "DEPARTMENT" && (
                <div>
                  <label className="block text-xs font-medium">Department</label>
                  <StudioSelect
                    value={emailScopeId}
                    onChange={(e) => setEmailScopeId(e.target.value)}
                    disabled={departments.length === 0}
                    className="mt-1 w-full text-xs"
                  >
                    {departments.length === 0 ? (
                      <option value="">No departments created yet</option>
                    ) : (
                      departments.map((d) => (
                        <option key={d.id} value={d.id}>
                          {d.label}
                        </option>
                      ))
                    )}
                  </StudioSelect>
                </div>
              )}
              {emailScopeType === "SECTION" && (
                <div className="sm:col-span-3">
                  <AcademicScopeSelectors
                    mode="form"
                    includeDepartment
                    sections={sections}
                    value={emailSectionScope}
                    onChange={(next) => {
                      setEmailSectionScope(next);
                      setEmailScopeId(next.sectionId);
                    }}
                  />
                </div>
              )}
            </div>

            {emailScopeType === "SECTION" && sections.length === 0 && (
              <p className="rounded-xl border border-amber-500/30 bg-amber-500/10 px-3 py-2 text-xs text-amber-400">
                {emailRequiresSection
                  ? "No sections have been created yet. Create a Section under Structure before inviting Student or CR members."
                  : "No sections have been created yet. Switch Scope to Whole Organization or add sections under Structure first."}
              </p>
            )}

            <div>
              <label className="block text-xs font-medium">
                Invite Message (Optional)
              </label>
              <input
                maxLength={500}
                value={customMessage}
                onChange={(e) => setCustomMessage(e.target.value)}
                placeholder="e.g. Please sign in with your college Gmail to access CSM notes and schedules."
                className="mt-1 w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs dark:border-slate-700 dark:bg-slate-950"
              />
            </div>

            <div>
              <label className="block text-xs font-medium">
                Paste emails (comma, space, or newline separated)
              </label>
              <textarea
                rows={4}
                value={rawEmails}
                onChange={(e) => setRawEmails(e.target.value)}
                placeholder="alice@gmail.com, bob@gmail.com&#10;carol@college.edu"
                className="mt-1 w-full rounded-xl border border-slate-300 bg-white p-3 font-mono text-xs dark:border-slate-700 dark:bg-slate-950"
              />
            </div>

            {rawEmails.trim() && (
              <div className="rounded-xl bg-slate-50 p-3 text-xs dark:bg-slate-950">
                <p className="font-semibold">
                  Preview: {emailPreview.validEmails.length} valid ·{" "}
                  {emailPreview.duplicateCount} duplicates removed ·{" "}
                  {emailPreview.invalidEntries.length} invalid
                </p>
                {emailPreview.invalidEntries.length > 0 && (
                  <p className="mt-1 text-red-600">
                    Invalid: {emailPreview.invalidEntries.join(", ")}
                  </p>
                )}
              </div>
            )}

            <button
              type="submit"
              disabled={
                sendingBatch ||
                emailPreview.validEmails.length === 0 ||
                ((emailScopeType === "SECTION" ||
                  emailScopeType === "DEPARTMENT") &&
                  !resolvedEmailScopeId)
              }
              className="inline-flex items-center gap-1.5 rounded-xl bg-indigo-600 px-4 py-2 text-xs font-semibold text-white hover:bg-indigo-500 disabled:opacity-50"
            >
              <Send className="h-3.5 w-3.5" />
              {sendingBatch
                ? "Sending Invites..."
                : `Send ${emailPreview.validEmails.length} Invites`}
            </button>
          </form>

          <div className="overflow-x-auto rounded-2xl border border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900">
            <table className="w-full text-left text-xs">
              <thead>
                <tr className="border-b border-slate-200 text-slate-500 dark:border-slate-800">
                  <th className="px-4 py-3 font-semibold">Email</th>
                  <th className="px-4 py-3 font-semibold">Role</th>
                  <th className="px-4 py-3 font-semibold">Status</th>
                  <th className="px-4 py-3 font-semibold text-right">
                    Actions
                  </th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {emailInvites.map((inv) => (
                  <tr key={inv.id}>
                    <td className="px-4 py-3 font-mono">{inv.email}</td>
                    <td className="px-4 py-3">{inv.roleName}</td>
                    <td className="px-4 py-3">
                      <span className="rounded-full bg-slate-100 px-2 py-0.5 font-semibold dark:bg-slate-800">
                        {inv.effectiveStatus}
                      </span>
                      {inv.errorMessage && inv.effectiveStatus === "FAILED" && (
                        <p className="mt-1 max-w-xs text-[11px] text-rose-400">
                          {inv.errorMessage}
                        </p>
                      )}
                    </td>
                    <td className="px-4 py-3 text-right">
                      {inv.effectiveStatus !== "ACCEPTED" &&
                        inv.effectiveStatus !== "CANCELLED" && (
                          <div className="inline-flex gap-1.5">
                            <button
                              type="button"
                              disabled={emailActionId === inv.id}
                              onClick={() =>
                                void handleEmailAction(inv.id, "RESEND")
                              }
                              className="rounded border border-slate-200 px-2 py-1 hover:bg-slate-100 disabled:opacity-50 dark:border-slate-700"
                            >
                              {emailActionId === inv.id ? "Sending..." : "Resend"}
                            </button>
                            <button
                              type="button"
                              disabled={emailActionId === inv.id}
                              onClick={() =>
                                void handleEmailAction(inv.id, "CANCEL")
                              }
                              className="inline-flex items-center gap-1 rounded border border-red-200 px-2 py-1 text-red-600 hover:bg-red-50 disabled:opacity-50 dark:border-red-900/50"
                            >
                              <XCircle className="h-3 w-3" /> Cancel
                            </button>
                          </div>
                        )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </div>
  );
}
