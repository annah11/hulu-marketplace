import type { Metadata } from "next";
import { RequireAuth } from "@/components/require-auth";
import { ProfileView } from "@/components/views/profile-view";

export const metadata: Metadata = { title: "My profile", robots: { index: false } };

export default function ProfilePage() {
  return (
    <RequireAuth>
      <ProfileView />
    </RequireAuth>
  );
}
