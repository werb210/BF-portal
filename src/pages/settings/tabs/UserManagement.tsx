import { useEffect, useMemo, useState } from "react";
import { UserAvatar } from "@/components/ui/UserAvatar"; // BF_PORTAL_v909_AVATARS
import Button from "@/components/ui/Button";
import ModalFooterWithDelete from "@/components/ModalFooterWithDelete";
import ErrorBanner from "@/components/ui/ErrorBanner";
import Modal from "@/components/ui/Modal";
import Select from "@/components/ui/Select";
import Table from "@/components/ui/Table";
import { api } from "@/api";
import { useSettingsStore, type AdminUser } from "@/state/settings.store";
import { getErrorMessage } from "@/utils/errors";
import UserDetailsFields from "../components/UserDetailsFields";
import { useRoleChoices } from "@/roles/useRoleChoices"; // BF_PORTAL_v870_CRM_DATA_MODEL
import { assignRole, bodyForChoice, choiceForUser } from "@/roles/rolesApi"; // BF_PORTAL_v870_CRM_DATA_MODEL
import { confirmAction } from "@/lib/confirmAction"; // BF_PORTAL_COPY_ACCESS_v1

const UserManagement = () => {
  const {
    users,
    updateUserRole,
    setUserDisabled,
    statusMessage,
    fetchUsers,
    isLoadingUsers
  } = useSettingsStore();
  type UserFormState = {
    firstName: string;
    lastName: string;
    email: string;
    phone: string;
    role: string; // BF_PORTAL_v870_CRM_DATA_MODEL - "builtin:Staff" or "custom:<id>"
    silos: string[];
  };
  const { options: roleOptions, roles: customRoles } = useRoleChoices(); // BF_PORTAL_v870_CRM_DATA_MODEL

  const [userForm, setUserForm] = useState<UserFormState>({
    firstName: "",
    lastName: "",
    email: "",
    phone: "",
    role: "builtin:Staff",
    silos: ["BF"],
  });
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);
  const [formErrors, setFormErrors] = useState<Record<string, string>>({});
  const [editingUser, setEditingUser] = useState<AdminUser | null>(null);
  const [isSavingUser, setIsSavingUser] = useState(false);
  const [pendingUserIds, setPendingUserIds] = useState<Set<string>>(new Set());

  const visibleUsers = useMemo(() => users, [users]);
  const safeUsers = Array.isArray(visibleUsers) ? visibleUsers : [];

  const splitName = (name?: string) => {
    const normalized = name?.trim() ?? "";
    if (!normalized) return { firstName: "", lastName: "" };
    const [firstName, ...rest] = normalized.split(" ");
    return { firstName: firstName ?? "", lastName: rest.join(" ") };
  };

  useEffect(() => {
    let isMounted = true;
    fetchUsers().catch((error) => {
      if (!isMounted) return;
      setFormError(getErrorMessage(error, "Unable to load users."));
    });
    return () => {
      isMounted = false;
    };
  }, [fetchUsers]);

  const validateUserForm = () => {
    const errors: Record<string, string> = {};
    if (!userForm.firstName.trim()) errors.firstName = "First name is required.";
    if (!userForm.lastName.trim()) errors.lastName = "Last name is required.";
    if (!userForm.email.trim()) {
      errors.email = "Email is required.";
    } else if (!userForm.email.includes("@")) {
      errors.email = "Enter a valid email.";
    }
    return errors;
  };


  const normalizeUserPayloadForApi = (raw: Record<string, unknown>) => {
    const cleaned = Object.fromEntries(
      Object.entries(raw).filter(([, value]) => {
        if (value === null || value === undefined) return false;
        if (typeof value === "string") return value.trim().length > 0;
        if (Array.isArray(value)) return value.length > 0;
        return true;
      })
    ) as Record<string, unknown>;

    const silos = (Array.isArray(cleaned.silos) ? cleaned.silos : []) as string[];
    const siloAccess = silos.map((silo) => silo.toLowerCase());

    return {
      ...cleaned,
      // BF_PORTAL_BLOCK_v92_USER_ROLE_CASE_FIX_v1 — server enum is PascalCase
      role: String(cleaned.role ?? "Staff"),
      silos,
      silo: (silos[0] ?? "BF").toUpperCase(),
      silo_access: siloAccess,
    };
  };

  const setUserPending = (id: string, pending: boolean) => {
    setPendingUserIds((prev) => {
      const next = new Set(prev);
      if (pending) {
        next.add(id);
      } else {
        next.delete(id);
      }
      return next;
    });
  };

  // BF_PORTAL_v909_ADD_USER_DIRECT_NUMBER - optional: give the new person one of the free numbers (Settings > Phone lines).
  const [directNumber, setDirectNumber] = useState("");
  const [freeNumbers, setFreeNumbers] = useState<Array<{ number: string; label: string | null }> | null>(null);
  const [numbersNote, setNumbersNote] = useState<string | null>(null);
  useEffect(() => {
    if (!isModalOpen || editingUser) return;
    let live = true;
    setDirectNumber(""); setNumbersNote(null);
    Promise.resolve().then(() => api.get<{ configured?: boolean; numbers?: Array<{ number: string; label: string | null }> }>("/api/voice/available-numbers"))
      .then((r) => {
        if (!live) return;
        setFreeNumbers(Array.isArray(r?.numbers) ? r.numbers : []);
        if (r && r.configured === false) setNumbersNote("Phone lines are not connected on the server, so no numbers can be assigned yet.");
      })
      .catch(() => { if (live) { setFreeNumbers([]); setNumbersNote("The free numbers could not be loaded. You can assign one later in Settings > Phone lines."); } });
    return () => { live = false; };
  }, [isModalOpen, editingUser]);

  const onSaveUser = async () => {
    setFormError(null);
    const errors = validateUserForm();
    setFormErrors(errors);
    if (Object.keys(errors).length > 0) return;
    setIsSavingUser(true);
    try {
      const payload = normalizeUserPayloadForApi({
        first_name: userForm.firstName,
        last_name: userForm.lastName,
        firstName: userForm.firstName,
        lastName: userForm.lastName,
        email: userForm.email,
        phone: userForm.phone,
        ...bodyForChoice(userForm.role, customRoles), // BF_PORTAL_v870_CRM_DATA_MODEL - role, or role + custom_role_id
        silos: userForm.silos,
      });
      console.info("[UserManagement] outgoing user payload", payload);

      if (editingUser) {
        if (!editingUser.id) {
          setFormError("Missing user id. Please refresh and try again.");
          return;
        }
        await api.patch(`/api/users/${editingUser.id}`, payload);
      } else {
        const created = await api.post<{ user?: { id?: string }; data?: { id?: string }; id?: string }>(`/api/users`, payload);
        // BF_PORTAL_v909_ADD_USER_DIRECT_NUMBER
        const newId = created?.user?.id ?? created?.data?.id ?? created?.id ?? null;
        if (directNumber && newId) {
          try {
            await api.put(`/api/voice/direct-numbers/${newId}`, { direct_number: directNumber });
          } catch (e) {
            setFormError(`The user was added, but the phone number was not assigned: ${getErrorMessage(e, "try again in Settings > Phone lines.")}`);
            await fetchUsers();
            return;
          }
        }
      }
      await fetchUsers();
      setUserForm({ firstName: "", lastName: "", email: "", phone: "", role: "builtin:Staff", silos: ["BF"] });
      setEditingUser(null);
      setIsModalOpen(false);
    } catch (error: any) {
      const serverMessage = typeof error?.message === "string" && error.message.trim().length > 0
        ? error.message
        : getErrorMessage(error, "Unable to save user.");
      setFormError(serverMessage);
    } finally {
      setIsSavingUser(false);
    }
  };

  const onSubmitUser = async (event: React.FormEvent) => {
    event.preventDefault();
    await onSaveUser();
  };

  const onLoadUsers = async () => {
    setFormError(null);
    try {
      await fetchUsers();
    } catch (error) {
      setFormError(getErrorMessage(error, "Unable to load users."));
    }
  };

  const onUpdateRole = async (id: string, choice: string) => {
    if (!choice) return;
    if (!id) {
      setFormError("Missing user id. Please refresh and try again.");
      return;
    }
    setFormError(null);
    setUserPending(id, true);
    try {
      // BF_PORTAL_v870_CRM_DATA_MODEL - a custom role goes through PATCH /api/users/:id { custom_role_id }.
      if (choice.startsWith("custom:")) await assignRole(id, choice, customRoles);
      else await updateUserRole(id, choice.slice("builtin:".length) as AdminUser["role"]);
      await fetchUsers();
    } catch (error) {
      setFormError(getErrorMessage(error, "Unable to update user role."));
    } finally {
      setUserPending(id, false);
    }
  };

  const onToggleDisabled = async (id: string, disabled: boolean) => {
    if (!id) {
      setFormError("Missing user id. Please refresh and try again.");
      return;
    }
    setFormError(null);
    setUserPending(id, true);
    try {
      await setUserDisabled(id, disabled);
      await fetchUsers();
    } catch (error) {
      setFormError(getErrorMessage(error, "Unable to update user status."));
    } finally {
      setUserPending(id, false);
    }
  };

  // BF_PORTAL_COPY_ACCESS_v1 (Todd 2026-12-01, HubSpot parity) - give this person exactly the access another staff
  // member has: role, silos, record visibility and teams (POST /api/users/:id/copy-access).
  const [copyFrom, setCopyFrom] = useState("");
  const nameOf = (u: AdminUser) => u.name || [u.firstName ?? u.first_name, u.lastName ?? u.last_name].filter(Boolean).join(" ") || u.email;
  const onCopyAccess = async (): Promise<void> => {
    if (!editingUser?.id || !copyFrom) return;
    const source = users.find((u) => u.id === copyFrom);
    if (!(await confirmAction(`Give ${nameOf(editingUser)} the same role, silos, record visibility and teams as ${source ? nameOf(source) : "that person"}? They will be signed out if their role changes.`))) return;
    setFormError(null);
    setIsSavingUser(true);
    try {
      await api.post(`/api/users/${editingUser.id}/copy-access`, { from_user_id: copyFrom });
      await fetchUsers();
      setCopyFrom("");
      setIsModalOpen(false);
      setEditingUser(null);
    } catch (error) {
      setFormError(getErrorMessage(error, "Copying access failed."));
    } finally {
      setIsSavingUser(false);
    }
  };

  const onDeleteUser = async (): Promise<void> => {
    if (!editingUser?.id) return;
    setFormError(null);
    setIsSavingUser(true);
    try {
      await api.delete(`/api/users/${editingUser.id}`);
      await fetchUsers();
      setIsModalOpen(false);
      setEditingUser(null);
    } catch (error) {
      setFormError(getErrorMessage(error, "Delete failed."));
    } finally {
      setIsSavingUser(false);
    }
  };

  return (
    <section className="settings-panel" aria-label="User management">
      <header>
        <h2>Admin: User Management</h2>
        <p>
          Add users, set roles, and manage access. Admins add a user, and the user logs in via OTP to finish their
          profile.
        </p>
      </header>

      {formError && <ErrorBanner message={formError} />}

      <div className="settings-actions">
        <Button
          type="button"
          variant="secondary"
          onClick={onLoadUsers}
          disabled={isLoadingUsers}
          title={isLoadingUsers ? "User list is refreshing." : undefined}
        >
          {isLoadingUsers ? "Refreshing..." : "Refresh users"}
        </Button>
        <Button
          type="button"
          disabled={isLoadingUsers}
          title={isLoadingUsers ? "User list is refreshing." : undefined}
          onClick={() => {
            setEditingUser(null);
            setFormErrors({});
            setUserForm({ firstName: "", lastName: "", email: "", phone: "", role: "builtin:Staff", silos: ["BF"] });
            setIsModalOpen(true);
          }}
        >
          Add user
        </Button>
      </div>

      <div className="user-management__table">
        <Table headers={["Name", "Role", "Status", "Actions"]}>
          {safeUsers.map((user, index) => {
            const userId = user.id ?? "";
            const rowKey = userId || `user-${index}`;
            const safeEmail = user.email ?? "";
            const displayName =
              `${user.firstName ?? user.first_name ?? ""} ${user.lastName ?? user.last_name ?? ""}`.trim() ||
              user.name ||
              (safeEmail ? safeEmail.split("@")[0] : "Unknown user");
            const statusLabel = user.disabled ? "Disabled" : "Active";
            const roleValue = choiceForUser(user); // BF_PORTAL_v870_CRM_DATA_MODEL
            const isPending = userId ? pendingUserIds.has(userId) : false;
            return (
              <tr key={rowKey}>
                <td>
                  <div style={{ display: "flex", alignItems: "center", gap: 10 }}>{/* BF_PORTAL_v909_AVATARS */}
                  <UserAvatar name={displayName} url={(user as { profile_image_url?: string | null }).profile_image_url ?? null} size={32} />
                  <div>
                  <div className="user-table__name">{displayName}</div>
                  <div className="user-table__email">{user.email}</div>
                  </div>
                  </div>
                </td>
                <td>
                  <Select
                    label="Role"
                    value={roleValue}
                    onChange={(e) => onUpdateRole(userId, e.target.value)}
                    options={roleOptions}
                    hideLabel
                    disabled={isLoadingUsers || isPending || !userId}
                  />
                </td>
                <td>
                  <span className={`status-pill status-pill--${statusLabel.toLowerCase()}`}>{statusLabel}</span>
                </td>
                <td className="user-actions">
                  <Button
                    type="button"
                    variant="secondary"
                    onClick={() => onToggleDisabled(userId, !user.disabled)}
                    disabled={isLoadingUsers || isPending || !userId}
                    title={isPending ? "User update in progress." : isLoadingUsers ? "User updates are refreshing." : undefined}
                  >
                    {isPending ? "Updating..." : user.disabled ? "Enable" : "Disable"}
                  </Button>
                  <Button
                    type="button"
                    variant="ghost"
                    disabled={!userId}
                    onClick={() => {
                      const fallbackName = splitName(user.name);
                      setEditingUser(user);
                      setFormErrors({});
                      setUserForm({
                        firstName: user.firstName ?? user.first_name ?? fallbackName.firstName,
                        lastName: user.lastName ?? user.last_name ?? fallbackName.lastName,
                        silos: Array.isArray(user.silos) && user.silos.length > 0 ? user.silos : [(user.silo ?? "BF")],
                        email: user.email ?? "",
                        phone: user.phone ?? "",
                        role: roleValue
                      });
                      setIsModalOpen(true);
                    }}
                  >
                    Edit
                  </Button>
                </td>
              </tr>
            );
          })}
          {safeUsers.length === 0 && (
            <tr>
              <td colSpan={4}>No users have been added yet.</td>
            </tr>
          )}
        </Table>
      </div>

      <div className="user-management__cards">
          {safeUsers.map((user, index) => {
            const userId = user.id ?? "";
            const cardKey = userId || `user-${index}`;
            const safeEmail = user.email ?? "";
            const displayName =
              `${user.firstName ?? user.first_name ?? ""} ${user.lastName ?? user.last_name ?? ""}`.trim() ||
              user.name ||
              (safeEmail ? safeEmail.split("@")[0] : "Unknown user");
            const statusLabel = user.disabled ? "Disabled" : "Active";
            const roleValue = choiceForUser(user); // BF_PORTAL_v870_CRM_DATA_MODEL
            const isPending = userId ? pendingUserIds.has(userId) : false;
            return (
            <div key={cardKey} className="user-card">
              <div className="user-card__header">
                <div>
                  <div className="user-card__name">{displayName}</div>
                  <div className="user-card__email">{user.email}</div>
                </div>
                <span className={`status-pill status-pill--${statusLabel.toLowerCase()}`}>{statusLabel}</span>
              </div>
              <div className="user-card__body">
                <Select
                  label="Role"
                  value={roleValue}
                  onChange={(e) => onUpdateRole(userId, e.target.value)}
                  options={roleOptions}
                  disabled={isLoadingUsers || isPending || !userId}
                />
                <div className="user-card__actions">
                  <Button
                    type="button"
                    variant="secondary"
                    onClick={() => onToggleDisabled(userId, !user.disabled)}
                    disabled={isLoadingUsers || isPending || !userId}
                    title={isPending ? "User update in progress." : isLoadingUsers ? "User updates are refreshing." : undefined}
                  >
                    {isPending ? "Updating..." : user.disabled ? "Enable" : "Disable"}
                  </Button>
                  <Button
                    type="button"
                    variant="ghost"
                    disabled={!userId}
                    onClick={() => {
                      const fallbackName = splitName(user.name);
                      setEditingUser(user);
                      setFormErrors({});
                      setUserForm({
                        firstName: user.firstName ?? user.first_name ?? fallbackName.firstName,
                        lastName: user.lastName ?? user.last_name ?? fallbackName.lastName,
                        silos: Array.isArray(user.silos) && user.silos.length > 0 ? user.silos : [(user.silo ?? "BF")],
                        email: user.email ?? "",
                        phone: user.phone ?? "",
                        role: roleValue
                      });
                      setIsModalOpen(true);
                    }}
                  >
                    Edit
                  </Button>
                </div>
              </div>
            </div>
          );
        })}
        {safeUsers.length === 0 && <div className="user-card user-card--empty">No users have been added yet.</div>}
      </div>

      {statusMessage && <div role="status">{statusMessage}</div>}

      {isModalOpen && (
        <Modal title={editingUser ? "Edit user" : "Add user"} onClose={() => setIsModalOpen(false)}>
          <form className="settings-grid modal-form" onSubmit={onSubmitUser} aria-label="Add user form">
            <UserDetailsFields
              firstName={userForm.firstName}
              lastName={userForm.lastName}
              email={userForm.email}
              phone={userForm.phone ?? ""}
              errors={formErrors}
              onChange={(updates) => setUserForm((prev) => ({ ...prev, ...updates }))}
            />
            <div className="ui-field">
              <label className="ui-field__label">Silo access</label>
              <div style={{ display: "flex", flexDirection: "column", gap: 8, padding: 12, background: "var(--ui-card-bg)", border: "1px solid var(--ui-border)", borderRadius: 6 }}>
                {[
                  { v: "BF", label: "BF — Boreal Financial" },
                  { v: "BI", label: "BI — Boreal Risk Management" },
                  { v: "SLF", label: "SLF — Site Level Financial" },
                  { v: "KS", label: "KS — Keystone (CRM only)" }, // BF_PORTAL_v850_KS_CRM
                ].map(({ v, label }) => (
                  <label key={v} style={{ display: "flex", alignItems: "center", gap: 8, fontSize: 14, color: "var(--ui-text)" }}>
                    <input
                      type="checkbox"
                      disabled={userForm.role === "builtin:Admin"}
                      checked={userForm.role === "builtin:Admin" ? true : userForm.silos.includes(v)}
                      onChange={(e) => {
                        setUserForm((prev) => {
                          const set = new Set(prev.silos);
                          if (e.target.checked) set.add(v); else set.delete(v);
                          const nextSilos = Array.from(set);
                          return { ...prev, silos: nextSilos.length > 0 ? nextSilos : ["BF"] };
                        });
                      }}
                    />
                    {label}
                  </label>
                ))}
              </div>
              {userForm.role === "builtin:Admin" && (
                <p style={{ fontSize: 11, color: "var(--ui-text-muted)", marginTop: 4 }}>
                  Admin users have access to all silos.
                </p>
              )}
            </div>
            {!editingUser && (
              <div className="ui-field" data-testid="add-user-direct-number">
                <label className="ui-field__label" htmlFor="add-user-direct-number">Assign a direct phone number (optional)</label>
                <select id="add-user-direct-number" value={directNumber} onChange={(e) => setDirectNumber(e.target.value)} style={{ padding: 8, borderRadius: 6, border: "1px solid var(--ui-border)" }}>
                  <option value="">No direct number</option>
                  {(freeNumbers ?? []).map((n) => <option key={n.number} value={n.number}>{n.number}{n.label ? ` (${n.label})` : ""}</option>)}
                </select>
                <p style={{ fontSize: 12, color: "var(--ui-text-muted)", marginTop: 4 }}>
                  {numbersNote ?? (freeNumbers === null ? "Loading the free numbers…" : freeNumbers.length === 0 ? "No free numbers. Buy one in Twilio, then assign it in Settings > Phone lines." : "Calls to this number ring only this person, then their voicemail.")}
                </p>
              </div>
            )}
            {editingUser?.id && (
              <div className="ui-field" data-testid="copy-access">
                <label className="ui-field__label" htmlFor="copy-access-from">Copy access from another person</label>
                <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
                  <select id="copy-access-from" value={copyFrom} onChange={(e) => setCopyFrom(e.target.value)} style={{ padding: 8, borderRadius: 6, border: "1px solid var(--ui-border)", flex: 1, minWidth: 180 }}>
                    <option value="">Pick a person</option>
                    {users.filter((u) => u.id !== editingUser.id && !u.disabled).map((u) => <option key={u.id} value={u.id}>{nameOf(u)} ({u.custom_role_name ?? u.role})</option>)}
                  </select>
                  <Button type="button" variant="secondary" disabled={!copyFrom || isSavingUser} onClick={() => void onCopyAccess()}>Copy access</Button>
                </div>
                <p style={{ fontSize: 12, color: "var(--ui-text-muted)", marginTop: 4 }}>Copies role, silos, record visibility and teams.</p>
              </div>
            )}
            <Select
              label="Role"
              value={userForm.role}
              onChange={(e) => setUserForm({ ...userForm, role: e.target.value })}
              options={roleOptions}
            />
            <ModalFooterWithDelete
              onCancel={() => setIsModalOpen(false)}
              onSave={() => void onSaveUser()}
              onDelete={editingUser?.id ? onDeleteUser : undefined}
              saveDisabled={isLoadingUsers || isSavingUser}
              deleting={isSavingUser}
              saveLabel={editingUser ? "Save changes" : "Add user"}
            />
          </form>
        </Modal>
      )}
    </section>
  );
};

export default UserManagement;
