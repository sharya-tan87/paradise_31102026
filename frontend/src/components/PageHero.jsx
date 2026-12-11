import React from 'react';
import { CheckCircle } from 'lucide-react';

/**
 * Compact hero for the inner public pages (About, Services, Contact).
 * The page's <main> is pulled up under the transparent sticky Header (-mt-[88px]), so the top
 * padding adds the header height (88px) to the visible spacing (py-16, lg:py-20).
 *
 *   title        h1 content (may contain <br />)
 *   description  lead paragraph
 *   imageSrc     decorative mascot illustration (alt="")
 *   actions      optional CTA links, laid out in a row from sm up
 *   trustItems   optional short strings shown with a check icon under the hero
 */
const PageHero = ({ title, description, imageSrc, imageWidth = 1000, imageHeight = 1000, actions = null, trustItems = [] }) => (
    <section className="relative overflow-hidden bg-gradient-to-br from-white via-white to-brand-light/60 pt-[calc(88px+4rem)] pb-16 lg:pt-[calc(88px+5rem)] lg:pb-20">
        <div className="max-w-7xl mx-auto px-6 sm:px-8 lg:px-16 xl:px-20 w-full">
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-10 lg:gap-16 items-center">
                {/* Mascot: under the text on mobile, left column on desktop */}
                <div className="flex justify-center lg:justify-start order-2 lg:order-1">
                    <img
                        src={imageSrc}
                        alt=""
                        width={imageWidth}
                        height={imageHeight}
                        decoding="async"
                        className="w-full max-w-[220px] sm:max-w-[300px] lg:max-w-[440px] h-auto"
                    />
                </div>

                <div className="text-center lg:text-left space-y-6 lg:space-y-8 order-1 lg:order-2">
                    <h1 className="text-3xl sm:text-4xl lg:text-5xl font-bold leading-[1.35] text-brand-dark">
                        {title}
                    </h1>
                    {description && (
                        <p className="text-lg sm:text-xl text-body leading-relaxed max-w-2xl mx-auto lg:mx-0">
                            {description}
                        </p>
                    )}
                    {actions && (
                        <div className="flex flex-col sm:flex-row gap-3 sm:gap-4 justify-center lg:justify-start pt-2">
                            {actions}
                        </div>
                    )}
                </div>
            </div>

            {trustItems.length > 0 && (
                <ul className="flex flex-wrap justify-center gap-x-8 gap-y-3 pt-10 lg:pt-12 text-sm font-medium text-body">
                    {trustItems.map((item) => (
                        <li key={item} className="flex items-center gap-2 p-2">
                            <CheckCircle className="h-5 w-5 text-brand" aria-hidden="true" />
                            <span>{item}</span>
                        </li>
                    ))}
                </ul>
            )}
        </div>
    </section>
);

export default PageHero;
