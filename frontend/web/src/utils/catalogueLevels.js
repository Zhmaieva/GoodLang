// Grammar and Vocabulary use the same CEFR filters on every screen size.
export const CATALOGUE_LEVEL_FILTERS = [
    {id: "all", label: "All"},
    {id: "beginner", label: "A1–A2"},
    {id: "intermediate", label: "B1–B2"},
    {id: "advanced", label: "C1–C2"},
];
const GROUPS = {beginner: ["A1", "A2"], intermediate: ["B1", "B2"], advanced: ["C1", "C2"]};
export const matchesCatalogueLevel = (level, filter) => filter === "all"
    || Boolean(GROUPS[filter]?.includes(String(level ?? "").toUpperCase()));
