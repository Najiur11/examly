import { db } from "@/lib/db";
import { requireInstituteAdmin } from "@/lib/auth";

export type InstituteDetails = {
  id: string;
  name: string;
  address: string | null;
  phone: string | null;
  logo_path: string | null;
  student_code: string;
  teacher_code: string;
  status: string;
};

// Every institute admin page starts here: checks access and loads the institute
export async function loadInstituteAdmin() {
  const { user, institute } = await requireInstituteAdmin();
  const supabase = await db();
  const [{ data: details }, { data: overview }] = await Promise.all([
    supabase.from("institutes").select("id, name, address, phone, logo_path, student_code, teacher_code, status").eq("id", institute.id).single(),
    supabase.rpc("institute_overview", { p_inst: institute.id }),
  ]);
  return {
    user,
    institute,
    details: details as InstituteDetails,
    overview: (overview ?? {}) as Record<string, number | null>,
    supabase,
  };
}
