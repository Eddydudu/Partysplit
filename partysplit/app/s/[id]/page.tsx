import { PartyRoom } from "./PartyRoom";

export default async function SessionPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  return <PartyRoom sessionId={id} />;
}
