import markUrl from "../../assets/brand/opalus-mark.png";

type OpalusMarkProps = {
  className?: string;
  /** Accessible name; omit when decorative (e.g. beside visible “OPALUS” text). */
  title?: string;
};

/** Official OPALUS facet mark cropped from the approved lockup artwork. */
export function OpalusMark({ className, title }: OpalusMarkProps) {
  const decorative = title == null || title === "";
  return (
    <img
      className={className}
      src={markUrl}
      alt={decorative ? "" : title}
      aria-hidden={decorative ? true : undefined}
      draggable={false}
    />
  );
}
