export type Role = "teacher" | "student" | "parent" | "admin";

export type CurrentUser = {
  id: string;
  email: string;
  fullName: string;
  role: Role;
};

// What the login / signup forms get back from the server
export type AuthState = { error?: string; message?: string } | undefined;

export function homeFor(role: Role | string | null | undefined) {
  switch (role) {
    case "teacher":
      return "/teacher";
    case "parent":
      return "/parent";
    case "admin":
      return "/admin";
    default:
      return "/student";
  }
}

export const roleLabel: Record<Role, string> = {
  teacher: "Teacher",
  student: "Student",
  parent: "Parent",
  admin: "Super admin",
};
