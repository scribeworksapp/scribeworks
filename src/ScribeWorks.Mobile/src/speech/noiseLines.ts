// True when a decoded line is noise and must not be stored. `levelDb` is the line's phrase level, or null when unknown;
// a rule that needs the level never drops a line whose level is null.
// TODO: drop bracketed labels at any level and known silence phrases only when quiet.
export const isNoiseLine: (text: string, levelDb: number | null) => boolean = () => false;
