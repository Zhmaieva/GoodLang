let sync = async () => ({isSuccess: false});
export const configureLearningSync = handler => {sync = handler;};
export const callDataSyncApi = payload => sync(payload);
