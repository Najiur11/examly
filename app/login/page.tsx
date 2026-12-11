import { LoginForm } from "@/components/auth/login-form";
import { demoEnabled } from "@/lib/demo";

export default function LoginPage() {
  return <LoginForm demo={demoEnabled()} />;
}
