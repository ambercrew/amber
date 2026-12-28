import { detectCodeLanguages } from "../../../../features/Import/normalize/detectCodeLanguages";
import { guessCodeLanguages } from "../../../../features/Import/normalize/guessCodeLanguages";

vi.mock(import("../../../../features/Import/normalize/detectCodeLanguages"));

/** Answers for each block, by its code: the model's confidences by its ids. */
function mockModel(answers: Record<string, Record<string, number>>) {
	vi.mocked(detectCodeLanguages).mockImplementation(async codes =>
		Promise.resolve(
			codes.map(code =>
				Object.entries(answers[code]).map(
					([languageId, confidence]) => ({ languageId, confidence }),
				),
			),
		),
	);
}

function parse(html: string): Document {
	return new DOMParser().parseFromString(html, "text/html");
}

function languagesIn(doc: Document) {
	return Array.from(doc.querySelectorAll("pre"), pre =>
		pre.getAttribute("data-language"),
	);
}

describe("guessCodeLanguages", () => {
	it("Should set the language when the model is confident", async () => {
		// Arrange

		mockModel({ a: { sql: 0.6, py: 0.1 } });
		const doc = parse("<pre>a</pre>");

		// Act

		await guessCodeLanguages(doc);

		// Assert

		expect(languagesIn(doc)).toEqual(["sql"]);
	});

	it("Should leave a block when the model is unsure and nothing else tells", async () => {
		// Arrange

		mockModel({ a: { sql: 0.12, py: 0.05 } });
		const doc = parse("<pre>a</pre>");

		// Act

		await guessCodeLanguages(doc);

		// Assert

		expect(languagesIn(doc)).toEqual([null]);
	});

	it("Should set the document's language on an unsure block when other blocks are in it", async () => {
		// Arrange

		mockModel({
			a: { py: 0.7 },
			b: { py: 0.7 },
			unsure: { yaml: 0.07, py: 0.06 },
		});
		const doc = parse("<pre>a</pre><pre>b</pre><pre>unsure</pre>");

		// Act

		await guessCodeLanguages(doc);

		// Assert

		expect(languagesIn(doc)).toEqual(["python", "python", "python"]);
	});

	it("Should set the language other blocks name when the model is unsure", async () => {
		// Arrange

		mockModel({ unsure: { yaml: 0.07, py: 0.06 } });
		const doc = parse(
			'<pre class="language-python">a</pre><pre class="language-python">b</pre><pre>unsure</pre>',
		);

		// Act

		await guessCodeLanguages(doc);

		// Assert

		expect(languagesIn(doc)[2]).toBe("python");
	});

	it("Should keep another language when the model is confident against the document's", async () => {
		// Arrange

		mockModel({ a: { java: 0.8 }, b: { java: 0.8 }, c: { sql: 0.6 } });
		const doc = parse("<pre>a</pre><pre>b</pre><pre>c</pre>");

		// Act

		await guessCodeLanguages(doc);

		// Assert

		expect(languagesIn(doc)).toEqual(["java", "java", "sql"]);
	});

	it("Should leave a block when the model takes it for a language that stands for prose", async () => {
		// Arrange

		mockModel({ a: { csv: 0.8, sql: 0.05 } });
		const doc = parse("<pre>a</pre>");

		// Act

		await guessCodeLanguages(doc);

		// Assert

		expect(languagesIn(doc)).toEqual([null]);
	});

	it.each([
		["cs", "csharp"],
		["ex", "elixir"],
		["pm", "perl"],
		["sh", "shellscript"],
	])(
		"Should set Shiki's id when the model answers %s",
		async (id, expected) => {
			// Arrange

			mockModel({ a: { [id]: 0.8 } });
			const doc = parse("<pre>a</pre>");

			// Act

			await guessCodeLanguages(doc);

			// Assert

			expect(languagesIn(doc)).toEqual([expected]);
		},
	);

	it("Should set JSON without asking the model when a block is a JSON object", async () => {
		// Arrange

		const doc = parse('<pre>{ "name": "foo", "x": [1, 2] }</pre>');

		// Act

		await guessCodeLanguages(doc);

		// Assert

		expect(languagesIn(doc)).toEqual(["json"]);
		expect(detectCodeLanguages).not.toHaveBeenCalled();
	});

	it.each(["nohighlight", "no-highlight", "language-output"])(
		"Should leave a block when its class is %s",
		async className => {
			// Arrange

			const doc = parse(`<pre class="${className}">a</pre>`);

			// Act

			await guessCodeLanguages(doc);

			// Assert

			expect(languagesIn(doc)).toEqual([null]);
			expect(detectCodeLanguages).not.toHaveBeenCalled();
		},
	);

	it("Should read br elements as line breaks and keep them when a block has some", async () => {
		// Arrange

		mockModel({ "a\nb": { py: 0.8 } });
		const doc = parse("<pre>a<br>b</pre>");

		// Act

		await guessCodeLanguages(doc);

		// Assert

		expect(languagesIn(doc)).toEqual(["python"]);
		expect(doc.querySelector("pre")?.innerHTML).toBe("a<br>b");
	});
});
