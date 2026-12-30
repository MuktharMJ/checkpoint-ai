/** Show a mounted drawer as a native modal, including focus containment and reliable restoration.
 * @param {HTMLDialogElement} element
 */
export function modal(element) {
	const previouslyFocused =
		typeof document !== 'undefined' && document.activeElement instanceof HTMLElement
			? document.activeElement
			: null;
	element.showModal();
	return () => {
		if (element.open) element.close();
		queueMicrotask(() => {
			if (previouslyFocused && previouslyFocused.isConnected) {
				previouslyFocused.focus();
			}
		});
	};
}
