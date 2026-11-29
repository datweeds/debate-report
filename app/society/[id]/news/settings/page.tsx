import Link from "next/link";
import NewsSettings from "@/components/news/NewsSettings";
import { societyIdParam } from "@/lib/societyRef";

export default async function SocietyNewsSettingsPage({ params }: { params: Promise<{ id: string }> }) {
  // Moderators only; enforced by the settings API
  const societyId = await societyIdParam((await params).id);
  return (
    <div className="space-y-3">
      <div className="flex flex-wrap gap-4 text-xs">
        <Link href={`/dashboard/societies?society=${societyId}`} className="text-blue-400 hover:text-blue-300">← Back to Manage society</Link>
        <Link href={`/society/${societyId}/news`} className="text-slate-400 hover:text-slate-200">View News</Link>
      </div>
      <NewsSettings societyId={societyId} />
    </div>
  );
}
