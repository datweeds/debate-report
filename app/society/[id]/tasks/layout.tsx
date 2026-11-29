import FeatureGate from '@/components/societies/FeatureGate';
import JoinPanel from '@/components/societies/JoinPanel';

export default async function Layout({ children, params }: { children: React.ReactNode; params: Promise<{ id: string }> }) {
  const { id } = await params;
  return <FeatureGate id={id} feature="tasks"><JoinPanel id={id} section="tasks" why="Members keep their own task lists here and share tasks with each other." />{children}</FeatureGate>;
}
