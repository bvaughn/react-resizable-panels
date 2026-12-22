import { createContext } from "react";

// Lets a component that renders a Group internally (e.g. a Workspace split) describe it in development warnings;
// it should be reset for the Group's content, so that Groups within it aren't described the same way
export const GroupWarningPrefixContext = createContext<string | undefined>(
  undefined
);
