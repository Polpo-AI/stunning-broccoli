import Image from 'next/image';

// A first-frame render of the same sculpture is visible before WebGL loads,
// with JavaScript disabled, or if the graphics context cannot be created.
export default function PolpoPoster() {
  return (
    <Image
      src="/polpo-sculpture-poster.png"
      alt=""
      width={1027}
      height={800}
      sizes="(max-width: 760px) 100vw, (max-width: 1728px) 60vw, 930px"
      quality={80}
      priority
      draggable={false}
    />
  );
}
