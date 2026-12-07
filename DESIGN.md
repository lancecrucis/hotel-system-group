# DESIGN.md — Apple-Inspired UI Standards

## 1. Design direction
Create a premium, calm, modern, minimal, and intuitive interface inspired by Apple's design ecosystem, without copying it. Prioritize clarity, restraint, consistency, usability, and craftsmanship. Every visual element should have a purpose. Preserve the product's identity.

## 2. Design principles
- Prefer simplicity over decoration and clarity over novelty.
- Use whitespace, alignment, typography, and grouping to establish hierarchy.
- Make the primary action obvious; make secondary actions quieter.
- Remove visual clutter, not useful information or functionality.
- Maintain appropriate density for dashboards, tables, and operational screens.
- Avoid generic AI-generated aesthetics: excessive cards, pills, gradients, oversized headings, glowing accents, decorative icons, and unnecessary badges.

## 3. Visual foundations
Use existing design tokens and shared styles first. The following are defaults, not mandatory replacements for an established system.

| Element | Default |
|---|---|
| Font | Existing brand font, system sans-serif, or Inter |
| Page title | 28–32px, semibold |
| Section title | 18–22px, semibold |
| Body | 14–16px, regular |
| Supporting text | 12–14px, readable contrast |
| Body line height | 1.4–1.6 |
| Spacing scale | 4, 8, 12, 16, 24, 32, 48, 64px |
| Controls radius | 8–12px |
| Cards radius | 12–16px |
| Borders | 1px, subtle |
| Shadows | Soft, restrained, only when useful |
| Motion | 150–250ms for ordinary transitions |

## 4. Color and surfaces
- Preserve the existing brand accent unless explicitly asked to change it.
- Use a neutral canvas, clean surfaces, high-contrast primary text, and muted secondary text.
- Reserve the accent for primary actions, selection, and meaningful emphasis.
- Use semantic colors consistently for success, warning, error, and information; never rely on color alone.
- Prefer subtle surface contrast over heavy borders and shadows.
- Avoid decorative gradients, excessive glassmorphism, and saturated backgrounds unless justified by the product.
- If dark mode exists, preserve it and maintain equivalent hierarchy and contrast.

## 5. Layout and whitespace
- Use a consistent page grid, content alignment, and horizontal padding.
- Keep related elements close and unrelated sections further apart.
- Give page headers and major sections breathing room without wasting screen space.
- Align headings, controls, content edges, and table columns deliberately.
- Prefer open layouts over nesting every section inside a card.
- Keep content order predictable: context, primary actions, main content, supporting details.
- Use compact layouts where users need to scan large amounts of data.

## 6. Typography and icons
- Use one primary type family and a restrained set of font sizes and weights.
- Establish hierarchy through size, weight, spacing, and contrast rather than excessive bold text.
- Use clear, concise, sentence-case labels where appropriate.
- Keep numeric data easy to compare; use tabular numerals where supported.
- Reuse the existing icon library with consistent stroke, size, and alignment.
- Avoid decorative icons that do not improve comprehension. Give icon-only controls accessible names.

## 7. Components
- Buttons: distinguish primary, secondary, tertiary, and destructive actions; keep heights and padding consistent.
- Inputs: use clear labels, appropriate widths, subtle borders, visible focus, and helpful validation messages.
- Cards: use only for genuinely grouped content; keep padding and radius consistent.
- Tables: prioritize legibility, meaningful alignment, predictable actions, and compact but comfortable row spacing.
- Navigation: show the current location clearly; maintain consistent placement and interaction patterns.
- Modals: keep focused on one task, with a clear title and actions; preserve keyboard and focus behavior.
- Feedback: preserve or provide relevant loading, empty, error, success, disabled, hover, and focus states.
- Reuse existing components and tokens. Do not create duplicate component variants unnecessarily.

## 8. Motion and interactions
- Use subtle, responsive motion to communicate changes in state, not to decorate every element.
- Prefer opacity and transform transitions where appropriate.
- Avoid excessive entrance animations, bouncing, parallax, and distracting effects.
- Respect reduced-motion preferences and preserve existing interaction behavior.
- Do not add animation libraries solely for visual polish.

## 9. Responsiveness and accessibility
- Preserve and improve existing desktop, tablet, and mobile behavior.
- Adapt layout and content density instead of shrinking everything uniformly.
- Avoid unintended horizontal overflow; allow intentional scrolling for wide data tables.
- Maintain readable text, visible keyboard focus, accessible control names, and logical focus order.
- Target WCAG AA contrast: 4.5:1 for normal text and 3:1 for large text and relevant UI boundaries.
- Use comfortable touch targets (prefer 44px where practical; preserve accessible spacing in dense interfaces).

## 10. Screen-by-screen execution
When asked to polish or redesign a screen:
1. Inspect only the specified screen and the styles/components directly necessary to understand it.
2. Perform a brief internal visual audit: hierarchy, layout, spacing, typography, consistency, and usability.
3. Implement the highest-impact improvements directly, unless the user requests an audit or plan only.
4. Preserve all existing business logic, routes, data bindings, permissions, validation, and functional interactions.
5. Prefer the smallest coherent set of changes that achieves a polished result.
6. Reuse shared components, but avoid changing unrelated screens through global styles or shared components. Flag necessary cross-screen changes before expanding scope.
7. Do not introduce dependencies, restructure architecture, or rewrite working functionality just for appearance.
8. Keep planning and commentary brief. Do not generate extra reports or documentation unless requested.
9. Perform lightweight verification appropriate to the changes: inspect the diff and check for obvious syntax, import, styling, or integration errors. Use targeted lint/type checks if practical and needed. Do not run full test suites, lengthy browser audits, or repeated checks for styling-only changes unless requested or required to resolve a material risk.
10. Finish with a concise summary of changes and any checks not performed. The user will manually review the visual result and functionality.

Do not claim that a screen has been visually tested if it has not. Ask only when essential information is missing or a proposed change would materially affect functionality or unrelated screens.

## 11. Definition of done
A polished screen is cohesive, visually balanced, readable, responsive, and consistent with the established design language. Existing functionality is preserved by design, changes remain within scope, and obvious code issues are addressed. Final visual and functional acceptance belongs to the user.

When in doubt, simplify without sacrificing usability.
