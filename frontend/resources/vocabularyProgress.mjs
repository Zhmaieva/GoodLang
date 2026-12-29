export function vocabularyProgressLabel(words = []) {
    let known = 0;
    let needsPractice = 0;
    for (const word of words) {
        const status = word.displayStatus || word.status;
        if (status === 'learned') known += 1;
        else if (status === 'needsPractice' || status === 'needs practice') needsPractice += 1;
    }
    return `${known} known · ${needsPractice} ${needsPractice === 1 ? 'needs' : 'need'} practice`;
}
