declare module "cairn:page-meta" {
  const pageMeta: () => { title: string; site: string; author: string; published: string };
  export default pageMeta;
}
