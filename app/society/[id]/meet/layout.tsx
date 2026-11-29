import FeatureGate from '@/components/societies/FeatureGate';
import JoinPanel from '@/components/societies/JoinPanel';

export default async function Layout({ children, params }: { children: React.ReactNode; params: Promise<{ id: string }> }) {
  const { id } = await params;
  return <FeatureGate id={id} feature="meet"><JoinPanel id={id} section="meet" why="Members meet here by video or voice." />{children}</FeatureGate>;
}
