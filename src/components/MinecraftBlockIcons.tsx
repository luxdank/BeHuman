interface BlockIconProps {
  name: string;
  color: string;
  size?: number;
}

export function MinecraftBlockIcon({
  name,
  color,
  size = 24,
}: BlockIconProps) {
  const key = name.toLowerCase();

  // Grass block emblem for header
  if (key === 'grass') {
    return (
      <svg
        width={size}
        height={size}
        viewBox="0 0 16 16"
        shapeRendering="crispEdges"
        aria-hidden="true"
      >
        <rect width="16" height="16" fill="#8B5A2B" />
        <rect x="0" y="0" width="16" height="5" fill="#55AA33" />
        <rect x="2" y="5" width="3" height="2" fill="#55AA33" />
        <rect x="7" y="5" width="2" height="3" fill="#55AA33" />
        <rect x="12" y="5" width="3" height="2" fill="#55AA33" />
        <rect x="1" y="1" width="3" height="2" fill="#6FD147" />
        <rect x="9" y="2" width="4" height="1" fill="#6FD147" />
        <rect x="3" y="9" width="2" height="2" fill="#6D4420" />
        <rect x="10" y="11" width="3" height="2" fill="#6D4420" />
        <rect x="6" y="13" width="2" height="2" fill="#A36E3D" />
      </svg>
    );
  }

  // Pixel ore block with stone matrix and colored ore flecks
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 16 16"
      shapeRendering="crispEdges"
      aria-hidden="true"
    >
      {/* Stone base */}
      <rect width="16" height="16" fill="#70757e" />
      <rect x="0" y="0" width="16" height="2" fill="#8c929c" />
      <rect x="0" y="14" width="16" height="2" fill="#555961" />
      <rect x="2" y="6" width="4" height="1" fill="#5b6069" />
      <rect x="9" y="10" width="4" height="1" fill="#5b6069" />
      {/* Ore veins in resource color */}
      <rect x="3" y="3" width="3" height="2" fill={color} />
      <rect x="4" y="5" width="2" height="1" fill={color} />
      <rect x="10" y="3" width="3" height="3" fill={color} />
      <rect x="6" y="8" width="3" height="2" fill={color} />
      <rect x="2" y="11" width="3" height="2" fill={color} />
      <rect x="11" y="11" width="2" height="2" fill={color} />
      {/* Specular pixel glint */}
      <rect x="3" y="3" width="1" height="1" fill="#ffffff" fillOpacity="0.65" />
      <rect x="10" y="3" width="1" height="1" fill="#ffffff" fillOpacity="0.65" />
      <rect x="6" y="8" width="1" height="1" fill="#ffffff" fillOpacity="0.65" />
    </svg>
  );
}
