"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { exigirAdmin } from "@/lib/adminAuth";
import { desconectarYoutube } from "@/lib/youtubeAnalytics";

export async function desconectarYoutubeAction() {
  await exigirAdmin();

  await desconectarYoutube();
  revalidatePath("/admin/youtube");
  revalidatePath("/admin");
  redirect("/admin/youtube");
}
