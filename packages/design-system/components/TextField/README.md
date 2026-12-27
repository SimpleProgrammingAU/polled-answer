# TextField

One line for the visitor to fill in: a name, or a number.

- The label is always there, above the field. Never use a placeholder in its place.
- A hint (`pa-hint`) goes between the label and the field, so it's read first. Join it to the field with `aria-describedby`.
- For a number, use `type="text"` with `inputmode="numeric"`, and `pa-input-number` for the width. A `type="number"` field changes its number when the page is scrolled over it.
- Accept what people type, such as spaces around a number, and tidy it yourself.

An error goes in the hint's place, with `aria-invalid="true"` on the field. See FieldError.
