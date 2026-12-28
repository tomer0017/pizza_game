/** Part of every JavaScript runtime the engine runs in, but not of the language library it is compiled against. */
declare global {
  function structuredClone<T>(value: T): T;
}
export {};
