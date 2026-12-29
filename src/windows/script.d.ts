/** The build puts a PowerShell script in as its text. */
declare module '*.ps1' {
  const text: string
  export default text
}
