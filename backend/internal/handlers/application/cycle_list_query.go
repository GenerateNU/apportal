package application

import "context"

func (a *ApplicationDB) cycleListFilter(ctx context.Context, cycleID string, q CycleListQuery, checkColumns func([]*ListColumn) error) (ApplicationFilter, []ListColumn, error) {
	filter, err := listFilter(cycleID, q.ApplicationListQuery)
	if err != nil {
		return filter, nil, err
	}
	if filter.ScoreFilters, err = parseScoreFilters(q.ScoreFilters); err != nil {
		return filter, nil, err
	}
	if filter.InterviewAnswers, err = parseInterviewAnswerFilters(q.InterviewAnswerFilters); err != nil {
		return filter, nil, err
	}
	if err := a.ResolveInterviewAnswerFilters(ctx, cycleID, filter.InterviewAnswers); err != nil {
		return filter, nil, err
	}
	if err := a.ResolveScoreFilters(ctx, cycleID, filter.ScoreFilters); err != nil {
		return filter, nil, err
	}
	columns, err := parseColumns(q.Columns)
	if err != nil {
		return filter, nil, err
	}
	if filter.Sort, err = parseSort(q.Sort); err != nil {
		return filter, nil, err
	}
	resolve := make([]*ListColumn, 0, len(columns)+1)
	for i := range columns {
		resolve = append(resolve, &columns[i])
	}
	if filter.Sort != nil {
		resolve = append(resolve, &filter.Sort.Column)
	}
	if checkColumns != nil {
		if err := checkColumns(resolve); err != nil {
			return filter, nil, err
		}
	}
	if err := a.ResolveColumns(ctx, cycleID, resolve); err != nil {
		return filter, nil, err
	}
	return filter, columns, nil
}

func (a *ApplicationDB) CheckCycleListQuery(ctx context.Context, cycleID string, q CycleListQuery) error {
	_, _, err := a.cycleListFilter(ctx, cycleID, q, nil)
	return err
}
