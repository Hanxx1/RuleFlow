"""Run C's shared scenarios against the shipped B factory, without Git blobs.

The historical experiment remains unchanged; its diagnostic legacy-callback
tests are deliberately not imported as acceptance criteria for this factory.
"""
import pytest
from app.services import course_materials, knowledge
from cm004_composition_checks import (
    composition as shared_fixture,
    test_proposed_composition_lists_and_searches_actual_import_with_real_lines,
    test_scoped_search_excludes_same_owner_unlinked_and_foreign_documents,
    test_empty_course_does_not_fall_back_to_owner_library,
    test_scope_filter_runs_before_capacity_limit_and_scoring,
    test_no_match_is_not_an_answer,
    test_proposed_composition_blocks_invalid_index_from_actual_search,
    test_two_terms_shared_original_unlink_keeps_other_course_and_original,
    test_foreign_scope_is_not_readable_and_foreign_document_cannot_link,
    test_link_replay_and_stale_scope_do_not_add_links_or_receipts,
    test_receipt_failure_rolls_back_composed_link_without_touching_original,
)


@pytest.fixture
def b_modules():
    return knowledge, course_materials


@pytest.fixture
def composition(shared_fixture):
    db, prior, document, imported, other, metadata, root, reader, modules = shared_fixture
    service = course_materials.CourseMaterials.verified(
        db, prior.owner_id, original_root=root, read_metadata=reader)
    return db, service, document, imported, other, metadata, root, reader, modules


def test_without_build_history_never_infers_current_document_as_index_version(composition):
    db, service, document, _, _, _, root, *_ = composition
    unproven = course_materials.CourseMaterials.verified(db, service.owner_id, original_root=root)
    assert unproven.verify(document['id'], document['revision'], document['sha256']) == 'index_version_unknown'
