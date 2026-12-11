// The browser build of mammoth has the same API as the main package
declare module "mammoth/mammoth.browser" {
  const mammoth: typeof import("mammoth");
  export default mammoth;
}
