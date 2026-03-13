export async function loadClientConfig() {
  await import("../config.js");
  const data = window.DASHPACK_CONFIG ?? {};
  if (!data.dashpackKey) {
    throw new Error("dashpackKey nao definido em config.js.");
  }
  return data;
}
