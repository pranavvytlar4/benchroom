import { redirect } from "next/navigation";

export default function MembersInvitesPage() {
  redirect("/members?tab=links");
}
