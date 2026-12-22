export function feedbackPresentation(assessment, exercise = {}) {
    const notes = [];
    const add = (kind, fragment, correction, explanation = '') => {
        if (!notes.some(note => note.kind === kind && note.fragment === fragment && note.correction === correction))
            notes.push({kind, fragment: fragment || '', correction: correction || '', explanation});
    };
    if (!assessment.revealed) {
        [...(assessment.otherGrammar || []), ...(assessment.grammarChecks || [])]
            .filter(check => check.outcome === 'incorrect').forEach(check => add('grammar', check.fragment, check.correction, check.explanation));
        if (exercise.focus === 'grammar' && assessment.grammar === 'incorrect' && !notes.length)
            add('grammar', assessment.grammarEvidence?.fragment, '');
        (assessment.otherWords || []).filter(item => ['spelling','word_fit','omission'].includes(item.kind))
            .forEach(item => add('vocabulary', item.fragment, item.correction || item.word, item.explanation));
        if (exercise.focus === 'word' && assessment.word === 'incorrect') add('vocabulary', assessment.wordEvidence?.fragment, exercise.target?.word);
    }
    const targetIncorrect = exercise.focus === 'word' ? assessment.word === 'incorrect' : assessment.grammar === 'incorrect';
    const accepted = !assessment.revealed && assessment.meaning === 'correct' && !targetIncorrect && notes.length === 0;
    let feedback = accepted ? '' : assessment.feedback || '';
    if (notes.length === 1 && feedback && !notes[0].explanation) {notes[0].explanation = feedback; feedback = '';}
    return {accepted, notes: accepted ? [] : notes, feedback, title: assessment.revealed ? 'Example translation'
        : accepted ? 'Translation accepted' : assessment.meaning === 'uncertain' ? 'Needs another check' : 'A few things to fix'};
}
export function highlightedRuns(answer = '', notes = []) {
    const ranges = [];
    for (const {kind, fragment} of notes) {
        if (!fragment?.trim()) continue;
        let from = 0;
        while (from < answer.length) {
            const start = answer.toLowerCase().indexOf(fragment.toLowerCase(), from);
            if (start < 0) break;
            const end = start + fragment.length, letter = /[\p{L}\p{N}]/u;
            const inside = (start > 0 && letter.test(fragment[0]) && letter.test(answer[start - 1]))
                || (end < answer.length && letter.test(fragment.at(-1)) && letter.test(answer[end]));
            if (!inside && !ranges.some(range => start < range.end && end > range.start)) ranges.push({start, end, kind});
            from = end;
        }
    }
    let cursor = 0; const runs = [];
    for (const range of ranges.sort((a,b) => a.start-b.start)) {
        if (range.start > cursor) runs.push({text: answer.slice(cursor, range.start)});
        runs.push({text: answer.slice(range.start, range.end), kind: range.kind}); cursor = range.end;
    }
    if (cursor < answer.length) runs.push({text: answer.slice(cursor)});
    return runs;
}
export const statusColor = status => ['needs practice','needsPractice'].includes(status) ? '#c04834'
    : ['learned','recovered','mastered'].includes(status) ? '#597942'
        : ['in progress','inProgress'].includes(status) ? '#d98b35' : '#c9ccc3';
export const statusLabel = status => ['needs practice','needsPractice'].includes(status) ? 'Needs practice'
    : ['learned','recovered','mastered'].includes(status) ? 'Mastered'
        : ['in progress','inProgress'].includes(status) ? 'In progress' : 'Not tested';
export function parseAppLink(url) {
    try {
        let path;
        // React Native's built-in URL parser only extracts host/path for HTTP URLs.
        if (/^goodlang:/i.test(String(url))) path = '/' + String(url).slice(9).replace(/^\/+/, '').split(/[?#]/)[0];
        else {
            const link = new URL(url);
            if (link.protocol !== 'https:' || !['goodlang.app','www.goodlang.app'].includes(link.hostname)) return null;
            path = link.pathname;
        }
        if (path === '/vocabulary') return {tab: 'Vocabulary'};
        if (path === '/analytics' || path === '/grammar') return {tab: 'Grammar'};
        if (path === '/profile') return {profile: true};
        const rule = path.match(/^\/rule\/([A-Z_]+)\/?$/i); if (rule) return {rule: rule[1].toUpperCase()};
        const campaign = path.match(/^\/(?:try|practice)\/([a-z0-9-]+)\/?$/); if (campaign) return {campaign: campaign[1]};
        return {tab: 'Practice'};
    } catch {return null;}
}
