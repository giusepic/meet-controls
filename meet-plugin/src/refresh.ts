// Pure and undecorated: applies a key look to one Stream Deck key, remembering the last title sent.

export type LookTarget = {
    setImage(image: string): Promise<void>;
    setTitle(title?: string): Promise<void>;
};

export type Look = { image: string; title: string | undefined };

export type LookApplier = {
    /** Always sends the image; sends the title only when it differs from the last one applied to this key. */
    apply(id: string, target: LookTarget, look: Look): void;
    /** Drop what is remembered for a key (it disappeared, or reappeared and must be redrawn in full). */
    forget(id: string): void;
};

export function createLookApplier(): LookApplier {
    const titles = new Map<string, string | undefined>();
    return {
        apply(id, target, look) {
            void target.setImage(look.image).catch(() => {});
            if (titles.has(id) && titles.get(id) === look.title) return;
            titles.set(id, look.title);
            // setTitle() with no argument resets the key to the user's/manifest title, which is how a
            // transient "No ext" or "No call" is cleared. Passing undefined is deliberate.
            void target.setTitle(look.title).catch(() => {});
        },
        forget(id) {
            titles.delete(id);
        },
    };
}
