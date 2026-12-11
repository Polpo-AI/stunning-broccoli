export default function SolutionDrawing({ index }: { index: number }) {
  return (
    <svg viewBox="0 0 96 76" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" focusable="false" aria-hidden="true">
      {index === 0 && <>
        {[0, 1, 2, 3].map(layer => (
          <path key={layer} transform={`translate(${layer * 4} ${-layer * 4})`} d="M13 31a7 7 0 0 1 7-7h34a7 7 0 0 1 7 7v17a7 7 0 0 1-7 7H36l-11 9v-9h-5a7 7 0 0 1-7-7Z" />
        ))}
        <path d="M36 29h25" />
      </>}
      {index === 1 && <>
        {[0, 1, 2, 3].map(layer => (
          <path key={layer} transform={`translate(0 ${layer * 6})`} d="m48 9 32 16-32 16-32-16Z" />
        ))}
        <path d="m37 25 9 5 13-9" />
      </>}
      {index === 2 && <>
        {[0, 1, 2, 3].map(layer => (
          <g key={layer} transform={`translate(${layer * 3.2} ${-layer * 3.2})`}>
            <path d="m29 48-3 3a9 9 0 0 1-13-13l18-18a9 9 0 0 1 13 13l-6 6M47 36l4-4a9 9 0 0 1 13 13L46 63a9 9 0 0 1-13-13l6-6" />
            <path d="m28 48 22-22" />
          </g>
        ))}
      </>}
    </svg>
  );
}
