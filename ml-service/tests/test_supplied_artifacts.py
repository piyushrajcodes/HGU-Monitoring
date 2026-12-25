import openpyxl
import pandas as pd


def test_model_reproduces_supplied_anomaly_scores(portal):
    assert portal.history.scores["Timestamp"].equals(portal.history.data["Timestamp"])
    assert portal.history.model["training_rows"] == 9236
    assert portal.history.model["holdout_rows"] == 2309
    assert len(portal.history.model["feature_names"]) == 224


def test_outputs_match_analysis_workbook(portal, project_root):
    workbook_path = (
        project_root / "data" / "processed" / "HGU_cleaned_and_analysis.xlsx"
    )
    workbook = openpyxl.load_workbook(workbook_path, read_only=True, data_only=True)
    try:
        assert workbook.sheetnames == [
            "Cleaned_Data",
            "Tag_Quality_Audit",
            "Anomaly_Scores",
        ]
        clean_sheet = workbook["Cleaned_Data"]
        assert clean_sheet.max_row == len(portal.history.data) + 1
        assert clean_sheet.max_column == len(portal.history.data.columns)
        clean_excel = pd.read_excel(workbook_path, sheet_name="Cleaned_Data")
        clean_excel["Timestamp"] = pd.to_datetime(clean_excel["Timestamp"])
        pd.testing.assert_frame_equal(
            clean_excel, portal.history.data, check_dtype=False, check_exact=True
        )

        audit_sheet = workbook["Tag_Quality_Audit"]
        audit_rows = list(audit_sheet.iter_rows(min_row=2, values_only=True))
        assert len(audit_rows) == len(portal.history.audit)
        assert sum(int(row[1] or 0) for row in audit_rows) == 176
        audit_excel = pd.read_excel(workbook_path, sheet_name="Tag_Quality_Audit")
        pd.testing.assert_frame_equal(
            audit_excel,
            portal.history.audit,
            check_dtype=False,
            check_exact=False,
            rtol=1e-12,
            atol=1e-12,
        )

        score_sheet = workbook["Anomaly_Scores"]
        assert score_sheet.max_row == len(portal.history.scores) + 1
        workbook_candidates = sum(
            bool(row[5]) for row in score_sheet.iter_rows(min_row=2, values_only=True)
        )
        assert (
            workbook_candidates == portal.anomaly_service.summary()["candidate_count"]
        )
        scores_excel = pd.read_excel(workbook_path, sheet_name="Anomaly_Scores")
        scores_excel["Timestamp"] = pd.to_datetime(scores_excel["Timestamp"])
        pd.testing.assert_frame_equal(
            scores_excel,
            portal.history.scores,
            check_dtype=False,
            check_exact=False,
            rtol=1e-12,
            atol=1e-12,
        )
    finally:
        workbook.close()
