// The studio's file downloads: Save project, Export theme, and saving
// Claude's takes.

import { type Project, slug } from "./model"

export const download = (
  name: string,
  contents: string,
  type = "application/json",
) => {
  const url = URL.createObjectURL(new Blob([contents], { type }))
  const link = document.createElement("a")
  link.href = url
  link.download = name
  document.body.append(link)
  link.click()
  link.remove()
  setTimeout(() => URL.revokeObjectURL(url), 1000)
}

/**
 * A project as the file Save project writes and Import project reads,
 * `<name>.puncher.json`, or `<name>-<suffix>.puncher.json` to keep files
 * apart that would share a name. The name is the theme's slug without its
 * "custom-": that prefix belongs to the exported theme's id (the loader's
 * selector), not to a file the designer keeps.
 */
export const saveProject = (project: Project, suffix?: string) =>
  download(
    `${slug(project.name).replace(/^custom-/, "") || "theme"}${
      suffix ? `-${suffix}` : ""
    }.puncher.json`,
    JSON.stringify(project, null, 2),
  )
