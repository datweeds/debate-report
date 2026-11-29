import FeatureGate from '@/components/societies/FeatureGate';
import JoinPanel from '@/components/societies/JoinPanel';

export default async function Layout({ children, params }: { children: React.ReactNode; params: Promise<{ id: string }> }) {
  const { id } = await params;
  return <FeatureGate id={id} feature="polls"><JoinPanel id={id} section="polls" why="Only members can vote in this Society’s polls." signedInOnly />{children}</FeatureGate>;
}
