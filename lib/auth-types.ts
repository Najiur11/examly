export type Role = "teacher" | "student";

export type CurrentUser = {
  id: string;
  email: string;
  fullName: string;
  role: Role;
};

// What the login / signup forms get back from the server
export type AuthState = { error?: string; message?: string } | undefined;

export function homeFor(role: Role) {
  return role === "teacher" ? "/teacher" : "/student";
}
