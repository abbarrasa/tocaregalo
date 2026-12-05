export function hasDuplicatePaginationParameter(searchParams: URLSearchParams): boolean {
  return searchParams.getAll('limit').length > 1 || searchParams.getAll('cursor').length > 1;
}
