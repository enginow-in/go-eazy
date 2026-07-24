import { beginGlobalLoading, endGlobalLoading } from '../store/uiSlice'

export const withGlobalLoading = (dispatch, operation) => {
  dispatch(beginGlobalLoading())

  return Promise.resolve()
    .then(operation)
    .finally(() => {
      dispatch(endGlobalLoading())
    })
}
