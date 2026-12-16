import Workspace from "../workspace";
export default async function Page({
  params,
}: {
  params: Promise<{ slug?: string[] }>;
}) {
  const { slug = [] } = await params;
  return <Workspace view={slug[0] ?? "home"} id={slug[1]} />;
}
