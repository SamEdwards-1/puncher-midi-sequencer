"use client"

import Image from "next/image"
import { useState } from "react"

export function ShowcaseImages({
  images,
  width,
  height,
}: {
  images: { src: string; label?: string; alt: string }[]
  width: number
  height: number
}) {
  const [selected, setSelected] = useState(0)
  const image = images[selected]
  return (
    <div>
      <a href={image.src}>
        <Image
          className="h-auto w-full rounded-xl"
          src={image.src}
          width={width}
          height={height}
          alt={image.alt}
        />
      </a>
      {images.length > 1 && (
        <div className="mt-3 flex flex-wrap justify-center gap-2">
          {images.map(({ src, label }, index) => (
            <button
              key={src}
              type="button"
              aria-pressed={selected === index}
              onClick={() => setSelected(index)}
              className="cursor-pointer rounded-full border border-line px-3 py-2 text-sm hover:bg-soft aria-pressed:border-accent aria-pressed:bg-accent-soft aria-pressed:text-accent"
            >
              {label}
            </button>
          ))}
        </div>
      )}
    </div>
  )
}
